/** De server legt bij 422 zelf uit waarom, bijvoorbeeld bij de laatste admin. */
export function serverValidationMessage(error: unknown): string | undefined {
  const { statusCode, data } = (error ?? {}) as {
    statusCode?: number;
    data?: { message?: string };
  };
  return statusCode === 422 ? data?.message : undefined;
}
