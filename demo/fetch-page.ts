// In place of src/fetch-page.ts: browsers don't let one site read another's pages.
import type { Page } from "../src/fetch-page";

export const fetchPage = async (): Promise<Page> =>
  ({ error: "The demo can’t read other websites, because browsers don’t allow it. The real site can. Here, copy the recipe’s text and paste it below." });
