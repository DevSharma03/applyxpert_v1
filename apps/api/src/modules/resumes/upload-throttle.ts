import { SetMetadata } from '@nestjs/common';

export const UPLOAD_THROTTLE = 'resumes:uploadThrottle';
/** Opts a route into the stricter UPLOAD_RATE_LIMIT_PER_MIN throttler. */
export const UploadThrottle = () => SetMetadata(UPLOAD_THROTTLE, true);
