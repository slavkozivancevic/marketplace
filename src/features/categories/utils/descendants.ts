/**
 * Every category below `rootId` in a flat `{ id, parentId }` list, not
 * including `rootId` itself.
 *
 * Used to keep a category's own subtree out of its "parent" picker: moving a
 * department under one of its own subcategories closes a loop in `parentId`,
 * and `buildTree` only starts from roots, so the whole loop and everything
 * under it silently drops off the storefront. The server refuses the move too
 * (`updateCategory`); this only stops the form from offering it.
 *
 * Safe on data that already contains a loop: a node is visited at most once.
 */
export function collectDescendantIds(
  rootId: string,
  rows: readonly { id: string; parentId: string | null }[],
): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const row of rows) {
    if (row.parentId === null) continue;
    const list = childrenOf.get(row.parentId);
    if (list) list.push(row.id);
    else childrenOf.set(row.parentId, [row.id]);
  }

  const found = new Set<string>();
  const queue = [...(childrenOf.get(rootId) ?? [])];
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (id === rootId || found.has(id)) continue;
    found.add(id);
    queue.push(...(childrenOf.get(id) ?? []));
  }
  return found;
}
