// Copies the OMML→LaTeX converter into the edge-function shared folder.
// Edge functions can only import files under supabase/functions, so the client
// file (src/lib/docxImport/omml.ts) is the source of truth and this is the copy.
import { copyFileSync } from "node:fs";
copyFileSync("src/lib/docxImport/omml.ts", "supabase/functions/_shared/omml.ts");
console.log("omml.ts synced to supabase/functions/_shared/omml.ts");
