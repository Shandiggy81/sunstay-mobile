import { skylinePilotResponse } from '../../src/utils/skylinePilotEndpoint.js';

export default (request, context) => skylinePilotResponse(request, {
    context: context.deploy.context,
    env: key => Netlify.env.get(key),
});

export const config = { path: '/api/skyline-pilot', cache: 'manual' };
