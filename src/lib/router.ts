export type AppRoute =
  | { kind: 'today' }
  | { kind: 'archive' }
  | { kind: 'day'; date: string };

export function parseRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/archive') {
    return { kind: 'archive' };
  }
  const dayMatch = /^\/day\/(\d{4}-\d{2}-\d{2})$/.exec(clean);
  if (dayMatch) {
    return { kind: 'day', date: dayMatch[1] };
  }
  return { kind: 'today' };
}

export function routeToPath(route: AppRoute): string {
  switch (route.kind) {
    case 'today':
      return '/';
    case 'archive':
      return '/archive';
    case 'day':
      return `/day/${route.date}`;
  }
}
