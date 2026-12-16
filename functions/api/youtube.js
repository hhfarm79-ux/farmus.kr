import { handleYouTube } from "../../server/youtube.mjs";

export async function onRequest(context) {
  return handleYouTube(context.request, context.env, context);
}
