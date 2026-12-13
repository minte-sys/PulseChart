// Compare observed returns, never inferred trading recommendations.
export function directionChange(before: number, after: number) {
  const direction = (n: number) => (n > 0 ? 'Gain' : n < 0 ? 'Loss' : 'Flat');
  return direction(before) === direction(after)
    ? 'Direction unchanged'
    : direction(before) + ' → ' + direction(after);
}
