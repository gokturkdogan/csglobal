"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { ImmigrationOfficeEmptyState } from "@/components/tools/immigration-office/ImmigrationOfficeEmptyState";
import { ImmigrationOfficeFilters } from "@/components/tools/immigration-office/ImmigrationOfficeFilters";
import { ImmigrationOfficeList } from "@/components/tools/immigration-office/ImmigrationOfficeList";
import { filterImmigrationOffices } from "@/lib/immigration-office-filter";
import type { ImmigrationOfficePublicRecord } from "@/lib/repositories/immigration-office.repository";

type Props = {
  cities: string[];
  /** Tüm aktif kayıtlar sayfayla birlikte (ISR) gelir; filtreleme tarayıcıda yapılır, API isteği atılmaz. */
  offices: ImmigrationOfficePublicRecord[];
};

export function ImmigrationOfficeFinder({ cities, offices }: Props) {
  const [city, setCity] = useState("");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);

  const filteredOffices = useMemo(
    () => filterImmigrationOffices(offices, { city, search: deferredSearch }),
    [offices, city, deferredSearch],
  );

  return (
    <div className="space-y-6">
      <ImmigrationOfficeFilters
        city={city}
        search={search}
        cities={cities}
        onCityChange={setCity}
        onSearchChange={setSearch}
      />

      {filteredOffices.length === 0 ? (
        <ImmigrationOfficeEmptyState />
      ) : (
        <ImmigrationOfficeList offices={filteredOffices} />
      )}
    </div>
  );
}
