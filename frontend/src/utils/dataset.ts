export function datasetRelationName(datasetId: string): string {
  return `ds_${datasetId.replace(/-/g, '')}`;
}

export function shortIdentifier(identifier: string): string {
  if (identifier.length <= 12) {
    return identifier;
  }
  return `${identifier.slice(0, 8)}…`;
}
