import "server-only";

/**
 * Transforma latitude/longitude em um endereço aproximado usando o Nominatim
 * (OpenStreetMap), gratuito. Política de uso: no máximo 1 pedido por segundo e
 * um User-Agent identificando o app. Se falhar, a conversa fica só com as
 * coordenadas (o mapa continua funcionando).
 */
export type PlaceLabel = { label: string | null; city: string | null };

type NominatimAddress = Partial<
  Record<
    | "road"
    | "pedestrian"
    | "suburb"
    | "neighbourhood"
    | "city_district"
    | "city"
    | "town"
    | "village"
    | "municipality"
    | "state"
    | "country",
    string
  >
>;

export function labelFromAddress(a: NominatimAddress | undefined): PlaceLabel {
  if (!a) return { label: null, city: null };
  const city = a.city ?? a.town ?? a.village ?? a.municipality ?? null;
  const street = a.road ?? a.pedestrian ?? null;
  const area = a.suburb ?? a.neighbourhood ?? a.city_district ?? null;
  const parts = [street, area, city ?? a.state ?? a.country].filter((p): p is string => Boolean(p));
  const unique = parts.filter((p, i) => parts.indexOf(p) === i);
  return { label: unique.length ? unique.join(", ").slice(0, 300) : null, city: city ? city.slice(0, 120) : null };
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<PlaceLabel> {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", lat.toFixed(6));
  url.searchParams.set("lon", lng.toFixed(6));
  url.searchParams.set("zoom", "17");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("accept-language", "pt-BR");
  try {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": "GravaEu/1.0 (+https://grava-eu.vercel.app)" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { label: null, city: null };
    const body = (await res.json()) as { address?: NominatimAddress };
    return labelFromAddress(body.address);
  } catch {
    return { label: null, city: null };
  }
}

/** Link para abrir o ponto no mapa. */
export function mapUrl(lat: number, lng: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=17/${lat.toFixed(6)}/${lng.toFixed(6)}`;
}
