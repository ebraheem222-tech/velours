import { headers } from "next/headers";
import { startCurtain } from "./cloth";

/** The program as it is written into the page: without notes and indents. */
const program = startCurtain
  .toString()
  .replace(/^\s*\/\/.*$/gm, "")
  .replace(/\s+\/\/ .*$/gm, "")
  .replace(/\n\s+/g, "\n");

/**
 * Starts the live curtain of the stage (TheatreSet). Its small program is written into the page, so it
 * opens with the very first pictures instead of waiting for the rest of the scripts. It comes last in
 * the hero: a program in the middle would let the browser show half a stage, whose floor then jumps.
 * Without WebGL, without scripts, or for visitors who ask for less motion, the curtain of the
 * stylesheet stays (theatre.css).
 */
export async function CurtainCue() {
  const head = await headers();
  // Moving here from another page asks for data, not for a document: LiveCurtain starts it then.
  if ((head.get("sec-fetch-dest") ?? "document") !== "document") return null;
  return <script nonce={head.get("x-nonce") ?? undefined} dangerouslySetInnerHTML={{ __html: `(${program})(document.querySelector(".th-live"))` }} />;
}
