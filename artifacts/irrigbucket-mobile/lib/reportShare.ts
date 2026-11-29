import { Share } from 'react-native';
import {
  ApiError,
  createReportShare,
  getReportShare,
  revokeReportShare,
  type ShareLink,
} from '@workspace/api-client-react';

export type { ShareLink };

export async function loadShare(reportId: string): Promise<ShareLink | null> {
  const res = await getReportShare(reportId);
  return res.share;
}

export async function shareReport(reportId: string): Promise<ShareLink> {
  const res = await createReportShare(reportId);
  if (!res.share) throw new Error('No share link returned');
  return res.share;
}

export async function stopSharing(reportId: string): Promise<void> {
  await revokeReportShare(reportId);
}

export function describeShareError(err: unknown): string {
  if (err instanceof ApiError) {
    const code = (err.data as { code?: string } | null)?.code;
    if (code === 'SHARING_NOT_SET_UP') return "Sharing isn't switched on for this server yet.";
    switch (err.status) {
      case 401:
        return 'Sign in (Account) to share reports.';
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

export function shareMessage(farmName: string | null | undefined, businessName: string | null | undefined): string {
  let text = 'Your irrigation bucket test report';
  if (farmName) text += ` for ${farmName}`;
  if (businessName) text += ` from ${businessName}`;
  return text;
}

export async function sendShareLink(share: ShareLink, message: string): Promise<void> {
  await Share.share({
    title: 'Irrigation test report',
    message: `${message}\n${share.url}`,
    url: share.url,
  });
}
