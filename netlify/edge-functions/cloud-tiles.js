import { cloudTileResponse } from '../../src/utils/cloudTiles.js';

export default request => cloudTileResponse(request, { env: key => Netlify.env.get(key) });

export const config = { path: '/api/tiles/clouds/*', cache: 'manual' };
