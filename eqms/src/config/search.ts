/**
 * How long a search text waits, after the last key, before the screen asks the server (one value for the whole project). A search is typed, not clicked: every key would
 * otherwise be a request. Filters, sort and paging are clicks and are not delayed.
 */
export const SEARCH_DEBOUNCE_MS = 300;

/**
 * The search box of the top bar waits less than a list filter: its request is dropped when the next key arrives and its answers are remembered, so a short pause costs
 * nothing, while the person feels every 100 ms of the wait.
 */
export const GLOBAL_SEARCH_DEBOUNCE_MS = 150;
