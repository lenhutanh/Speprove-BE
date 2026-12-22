const routePermissions = new Set<string>()

export const registerRoutePermissions = (codes: readonly string[]): void => {
  codes.forEach((code) => routePermissions.add(code))
}

/** True when a route of the running program checks the code. Routes register their codes when they are declared. */
export const isRoutePermission = (code: string): boolean => routePermissions.has(code)
