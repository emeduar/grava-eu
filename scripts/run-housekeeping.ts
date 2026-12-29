import { createAdminClient } from "../worker/admin";
import { runHousekeeping } from "../worker/housekeeping";

runHousekeeping(createAdminClient())
  .then((result) => console.log(`[faxina] ${JSON.stringify(result)}`))
  .catch((error: unknown) => {
    console.error("[faxina] falha na rotina de retenção");
    if (error instanceof Error) console.error(error.message);
    process.exitCode = 1;
  });
