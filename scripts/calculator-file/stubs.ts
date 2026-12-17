// Stands in for next/navigation and sonner inside the downloaded calculator:
// there is no route to read and nothing to announce.
export const useParams = () => ({ id: "file" });
const quiet = () => {};
export const toast = Object.assign(quiet, { success: quiet, error: quiet });
