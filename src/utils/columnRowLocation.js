/**
 * Where the computer column scrolls to show a chosen venue's row: Virtuoso's `calculateViewLocation`.
 *
 * The chips share the list's scroller, so Virtuoso's own choice, lining up the bottom edges, overshoots: it measures
 * from the part of the list that shows now, and that grows as the chips scroll away. Top edges don't have that problem.
 * Only a row that's partly in view glides. A long glide passes rows that aren't measured yet, and stops when one
 * turns out taller than expected.
 */
export const columnRowLocation = (columnHeight) => ({ itemTop, itemBottom, viewportTop, viewportBottom, locationParams }) => {
    if (itemTop >= viewportTop && itemBottom <= viewportBottom) return null;
    const cutOffAtFoot = itemTop >= viewportTop && itemTop < viewportBottom;
    return cutOffAtFoot
        ? { ...locationParams, align: 'start', offset: itemBottom - itemTop + 8 - columnHeight }
        : { ...locationParams, align: 'start', behavior: 'instant' };
};
