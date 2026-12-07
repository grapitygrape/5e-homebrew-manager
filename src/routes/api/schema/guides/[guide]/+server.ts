import { json } from '@sveltejs/kit';
import { apiHandler, notFound } from '#lib/server/http.ts';
import { getGuideSchema } from '#lib/services/schema-service.ts';

export const GET = apiHandler(async ({ params }) => {
  const guide = params.guide ?? '';
  const schema = await getGuideSchema(guide);
  if (!schema) throw notFound(`Unknown guide: ${guide}`);
  return json(schema);
});
