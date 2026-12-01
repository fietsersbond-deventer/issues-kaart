/** Legacy icons are stored as "mdi-name"; all others as "prefix:name". */
export function toIconifyName(iconName: string): string {
  return iconName.includes(":")
    ? iconName
    : `mdi:${iconName.replace(/^mdi-/, "")}`;
}
