// Payment stages in the configured Wrike account's Default Workflow.
export const awaitingPaymentStatusId = process.env.WRIKE_AWAITING_PAYMENT_STATUS_ID || 'IEAGXKGCJMHQ23EG';
export const paidStatusId = process.env.WRIKE_PAID_STATUS_ID || 'IEAGXKGCJMHYZOP2';

export function isPaidStatusChange(event: {
	customStatusId?: string;
	oldCustomStatusId?: string;
}): boolean {
	return event.customStatusId === paidStatusId && event.oldCustomStatusId !== paidStatusId;
}
