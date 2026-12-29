/**
 * How far the computer column scrolls to show a chosen venue's row: `null` when it's all in view.
 *
 * Takes the row's and column's edges as they are on screen. Virtuoso's own sizes are a frame or two old, so a row
 * whose sun graph had just arrived was taken for a shorter one, and stayed cut off.
 * Only a row that's partly in view glides, and only as far as it needs to. A long glide passes rows that aren't
 * measured yet, and stops when one turns out taller than expected.
 */
export const columnRowScroll = ({ rowTop, rowBottom, columnTop, columnBottom, behavior }) => {
    if (rowTop >= columnTop && rowBottom <= columnBottom) return null;
    const cutOffAtFoot = rowTop >= columnTop && rowTop < columnBottom;
    return cutOffAtFoot
        ? { top: rowBottom + 8 - columnBottom, behavior }
        : { top: rowTop - columnTop, behavior: 'instant' };
};
