import { activity } from '../server/activity.js'
export default { fetch: (request: Request) => activity(request, 'approve') }
