type Item = Record<string, unknown>;

/** Applies the filters the client and exam lists send: a field name, or operator_min/max and from/to_date. */
function matchesFilters(item: Item, query: URLSearchParams): boolean {
  const bounds: [param: string, passes: (value: string) => boolean][] = [
    ['operator_min', (value) => Number(item.operator_count) >= Number(value)],
    ['operator_max', (value) => Number(item.operator_count) <= Number(value)],
    ['from_date', (value) => String(item.start_date) >= value],
    ['to_date', (value) => String(item.start_date) <= value],
  ];
  const withinBounds = bounds.every(([param, passes]) => !query.has(param) || passes(query.get(param)!));
  const fields = [...query].filter(([param]) => param in item);
  return withinBounds && fields.every(([param, value]) => String(item[param]).toLowerCase().includes(value.toLowerCase()));
}

/** Searches, filters, sorts and pages a list, replying in the shape the real API uses. */
export function paginate<T extends Item>(items: T[], query: URLSearchParams) {
  const page = Number(query.get('page') ?? 1);
  const limit = Number(query.get('limit') ?? 5);
  const search = query.get('search')?.toLowerCase() ?? '';
  const matches = items.filter((item) => JSON.stringify(item).toLowerCase().includes(search) && matchesFilters(item, query));
  const sortBy = query.get('sortBy');
  if (sortBy) {
    const direction = query.get('sortOrder') === 'desc' ? -1 : 1;
    matches.sort((a, b) => direction * String(a[sortBy]).localeCompare(String(b[sortBy]), undefined, { numeric: true }));
  }
  const totalPages = Math.max(1, Math.ceil(matches.length / limit));
  return {
    success: true,
    data: matches.slice((page - 1) * limit, page * limit),
    pagination: {
      page,
      limit,
      total: matches.length,
      total_pages: totalPages,
      has_next_page: page < totalPages,
      has_previous_page: page > 1,
    },
  };
}
