import { json } from '@sveltejs/kit';
import { apiHandler } from '#lib/server/http.ts';
import { getAllGuideSchemas } from '#lib/services/schema-service.ts';

export const GET = apiHandler(async () => json(await getAllGuideSchemas()));
