import {
  ApiError,
  createReportShare,
  getReportShare,
  revokeReportShare,
} from '@workspace/api-client-react';
import type { ShareLink } from '@workspace/api-client-react';

export type { ShareLink };

const opts = { credentials: 'include' as const };

export async function loadShare(reportId: string): Promise<ShareLink | null> {
  const res = await getReportShare(reportId, opts);
  return res.share;
}

export async function shareReport(reportId: string): Promise<ShareLink> {
  const res = await createReportShare(reportId, opts);
  if (!res.share) throw new Error('No share link returned');
  return res.share;
}

export async function stopSharing(reportId: string): Promise<void> {
  await revokeReportShare(reportId, opts);
}

/** Plain-language reason a share action failed. */
export function describeShareError(err: unknown): string {
  if (err instanceof ApiError) {
    const code = (err.data as { code?: string } | null)?.code;
    if (code === 'SHARING_NOT_SET_UP') return "Sharing isn't switched on for this server yet.";
    switch (err.status) {
      case 401:
        return 'Sign in to share reports.';
      case 402:
        return 'A subscription is needed to share reports.';
      case 404:
        return "This report hasn't finished syncing yet. Check your connection and try again in a moment.";
      case 503:
        return 'The server is waking up. Try again in a few seconds.';
    }
  }
  if (err instanceof TypeError) return "You're offline. Sharing needs an internet connection.";
  return "Couldn't update sharing. Please try again.";
}

/** Text that accompanies the link in the native share sheet. */
export function shareMessage(farmName: string | null | undefined, businessName: string | null | undefined): string {
  let text = 'Your irrigation bucket test report';
  if (farmName) text += ` for ${farmName}`;
  if (businessName) text += ` from ${businessName}`;
  return text;
}
