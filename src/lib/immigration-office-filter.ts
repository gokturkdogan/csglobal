import type { ImmigrationOfficePublicRecord } from "@/lib/repositories/immigration-office.repository";

export type ImmigrationOfficeFilter = {
  city?: string;
  search?: string;
};

function includesInsensitive(value: string | null, needle: string): boolean {
  return value != null && value.toLowerCase().includes(needle);
}

/**
 * Şehir + serbest metin filtresi. Hem sunucuda (/api/immigration-offices) hem tarayıcıda
 * (Göç İdaresi Bul aracı) aynı sonucu vermesi için tek yerde tutulur.
 */
export function filterImmigrationOffices<T extends ImmigrationOfficePublicRecord>(
  offices: readonly T[],
  filter: ImmigrationOfficeFilter,
): T[] {
  const city = filter.city?.trim().toLowerCase();
  const search = filter.search?.trim().toLowerCase() ?? "";

  return offices.filter((office) => {
    if (city && office.city.toLowerCase() !== city) return false;
    if (!search) return true;
    return (
      includesInsensitive(office.institutionName, search) ||
      includesInsensitive(office.city, search) ||
      includesInsensitive(office.district, search) ||
      includesInsensitive(office.address, search)
    );
  });
}
