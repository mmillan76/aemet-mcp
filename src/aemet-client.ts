/**
 * Cliente HTTP para AEMET OpenData.
 *
 * Particularidad de esta API: cada endpoint funciona en DOS pasos:
 *   1. GET al endpoint "de negocio" (p.ej. predicción de un municipio).
 *      No devuelve los datos, sino un sobre JSON: { estado, descripcion, datos, metadatos }.
 *      `datos` es una URL temporal (con validez limitada) donde está el contenido real.
 *   2. GET a esa URL `datos` para obtener el JSON real.
 *
 * Además, el contenido del paso 2 viene codificado en ISO-8859-15 (no UTF-8), pese a
 * servirse como application/json. Si se decodifica como UTF-8, las tildes y la "ñ"
 * salen corruptas. Por eso leemos el cuerpo como bytes (arrayBuffer) y lo decodificamos
 * explícitamente con TextDecoder antes de hacer JSON.parse.
 *
 * `avisos_cap` es la excepción: su paso 2 no es JSON sino un .tar.gz con ficheros
 * CAP (XML), así que ese endpoint tiene su propio método de descarga (fetchCapAlerts).
 */
import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import { extract as extractTar } from "tar-stream";
import { XMLParser } from "fast-xml-parser";

const gunzipAsync = promisify(gunzip);

const BASE_URL = "https://opendata.aemet.es/opendata/api";

/** Sobre común que devuelve el paso 1 de cualquier endpoint de AEMET. */
interface AemetEnvelope {
  descripcion: string;
  estado: number;
  datos?: string;
  metadatos?: string;
}

export class AemetApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
  ) {
    super(message);
    this.name = "AemetApiError";
  }
}

export class AemetClient {
  constructor(private readonly apiKey: string) {}

  /**
   * Predicción diaria específica de un municipio.
   * @param municipioCode Código INE del municipio (p.ej. "28079" para Madrid).
   *   AEMET acepta también el código con dígito de control (p.ej. "28079").
   */
  async getMunicipalityForecast(municipioCode: string): Promise<unknown> {
    const envelope = await this.fetchEnvelope(
      `/prediccion/especifica/municipio/diaria/${municipioCode}`,
    );
    return this.fetchDatos(envelope.datos!);
  }

  /**
   * Observación convencional (últimas ~12h, horaria) de una estación automática.
   * @param idema Indicativo climatológico de la estación (p.ej. "3195" = Madrid-Retiro).
   */
  async getStationObservation(idema: string): Promise<unknown> {
    const envelope = await this.fetchEnvelope(
      `/observacion/convencional/datos/estacion/${idema}`,
    );
    return this.fetchDatos(envelope.datos!);
  }

  /**
   * Últimos avisos meteorológicos vigentes (CAP) para un área.
   * @param area Código de área AEMET: "esp" (toda España) o código de CCAA, p.ej. "61" = Andalucía.
   */
  async getWeatherWarnings(area: string): Promise<unknown[]> {
    const envelope = await this.fetchEnvelope(`/avisos_cap/ultimoelaborado/area/${area}`);
    return this.fetchCapAlerts(envelope.datos!);
  }

  /**
   * Paso 1: llama al endpoint de negocio y devuelve el sobre { datos, metadatos, estado }.
   *
   * `await` aquí simplemente pausa esta función (no bloquea el hilo de Node) hasta que
   * la promesa de `fetch` se resuelve. El resto del programa sigue funcionando mientras tanto.
   */
  private async fetchEnvelope(path: string): Promise<AemetEnvelope> {
    let response: Response;
    try {
      response = await fetch(`${BASE_URL}${path}`, {
        headers: { api_key: this.apiKey },
      });
    } catch (cause) {
      throw new AemetApiError(
        `No se pudo conectar con AEMET OpenData: ${(cause as Error).message}`,
      );
    }

    // AEMET no siempre usa el status HTTP de forma consistente: una API key inválida
    // da un 401 HTTP real, pero un municipio no encontrado da HTTP 200 con estado:404
    // dentro del cuerpo. Por eso comprobamos ambas cosas.
    const envelope = (await this.safeParseJson(response)) as AemetEnvelope | null;

    if (response.status === 429 || envelope?.estado === 429) {
      throw new AemetApiError(
        "Límite de peticiones por minuto de AEMET superado. Reintenta más tarde.",
        429,
      );
    }

    if (!response.ok || !envelope || envelope.estado !== 200) {
      const statusCode = envelope?.estado ?? response.status;
      const description = envelope?.descripcion ?? response.statusText;
      throw new AemetApiError(
        `AEMET OpenData devolvió un error (${statusCode}): ${description}`,
        statusCode,
      );
    }

    if (!envelope.datos) {
      throw new AemetApiError(
        "AEMET OpenData respondió sin campo 'datos'; no hay URL de la que leer el contenido.",
      );
    }

    return envelope;
  }

  /** Paso 2: descarga la URL `datos` del sobre y la decodifica como ISO-8859-15. */
  private async fetchDatos<T>(datosUrl: string): Promise<T> {
    let response: Response;
    try {
      response = await fetch(datosUrl);
    } catch (cause) {
      throw new AemetApiError(
        `No se pudo descargar los datos desde AEMET: ${(cause as Error).message}`,
      );
    }

    if (!response.ok) {
      throw new AemetApiError(
        `Error descargando los datos (HTTP ${response.status})`,
        response.status,
      );
    }

    const bytes = await response.arrayBuffer();
    const text = new TextDecoder("iso-8859-15").decode(bytes);
    return JSON.parse(text) as T;
  }

  /**
   * Descarga la URL `datos` de `avisos_cap`, la descomprime (gzip → tar) y parsea
   * cada fichero CAP (XML) que contenga a un objeto JS. Un tar puede traer varios
   * avisos a la vez (uno por zona/fenómeno), de ahí que devolvamos un array.
   *
   * Los ficheros CAP declaran su propia codificación en la cabecera XML (normalmente
   * UTF-8) — a diferencia del resto de la API, que va en ISO-8859-15 — así que aquí
   * no reutilizamos el TextDecoder de fetchDatos.
   */
  private async fetchCapAlerts(datosUrl: string): Promise<unknown[]> {
    let response: Response;
    try {
      response = await fetch(datosUrl);
    } catch (cause) {
      throw new AemetApiError(
        `No se pudo descargar el aviso desde AEMET: ${(cause as Error).message}`,
      );
    }

    if (!response.ok) {
      throw new AemetApiError(
        `Error descargando el aviso (HTTP ${response.status})`,
        response.status,
      );
    }

    const downloadedBytes = Buffer.from(await response.arrayBuffer());

    // Pese a que el nombre de fichero sugiere .tar.gz, AEMET no siempre comprime
    // el contenido (Content-Type "application/x-gtar" es ambiguo: a veces es tar
    // sin comprimir). Comprobamos la cabecera mágica de gzip (0x1f 0x8b) en vez de
    // asumir compresión ciegamente.
    const isGzip = downloadedBytes[0] === 0x1f && downloadedBytes[1] === 0x8b;
    const tarBytes = isGzip ? await gunzipAsync(downloadedBytes) : downloadedBytes;

    const extract = extractTar();
    extract.end(tarBytes);

    const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
    const alerts: unknown[] = [];

    // tar-stream expone el propio extractor y cada entrada como async iterables:
    // el `for await` externo recorre los ficheros del tar, el interno lee los
    // trozos (chunks) de bytes de cada fichero hasta que se agota su stream.
    for await (const entry of extract) {
      const chunks: Buffer[] = [];
      for await (const chunk of entry) {
        chunks.push(chunk as Buffer);
      }
      const xml = Buffer.concat(chunks).toString("utf-8");
      alerts.push(xmlParser.parse(xml));
    }

    return alerts;
  }

  /** Intenta parsear el cuerpo como JSON sin lanzar si el body está vacío o no es JSON. */
  private async safeParseJson(response: Response): Promise<unknown | null> {
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
}
