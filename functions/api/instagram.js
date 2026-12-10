import { handleInstagram } from "../../server/instagram.mjs";

export async function onRequest(context) {
  return handleInstagram(context.request, context.env);
}
