'use client';
import { ConfirmAction } from './actions';

/** Approve / request changes / reject for a creator or business profile awaiting review. */
export function ProfileReviewActions({ kind, id, name, pending }: { kind: 'creators' | 'businesses'; id: string; name: string; pending: boolean }) {
  const noun = kind === 'creators' ? 'creator' : 'business';
  const path = `/v1/admin/${kind}/${id}/review`;
  const disabledReason = pending ? undefined : 'Only profiles waiting for review can be decided';
  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmAction
        label="Approve"
        icon="approve"
        variant="primary"
        title={`Approve ${name}`}
        consequence={
          kind === 'creators'
            ? 'The profile becomes active and visible in discovery. The creator is notified. Platform settings may require a verified permit first.'
            : 'The business is verified and can send offers. The owner is notified.'
        }
        confirmLabel="Approve profile"
        path={path}
        body={{ decision: 'approve' }}
        reason="optional"
        reasonLabel={`Note to the ${noun}`}
        permission="users.review"
        disabledReason={disabledReason}
        successMessage="Approved"
      />
      <ConfirmAction
        label="Request changes"
        icon="fileWarning"
        title={`Request changes from ${name}`}
        consequence={`The ${noun} is asked to update the profile and resubmit. Your reason is shown to them.`}
        confirmLabel="Request changes"
        path={path}
        body={{ decision: 'request_changes' }}
        reasonLabel={`What should the ${noun} change?`}
        permission="users.review"
        disabledReason={disabledReason}
        successMessage="Changes requested"
      />
      <ConfirmAction
        label="Reject"
        icon="reject"
        variant="danger"
        title={`Reject ${name}`}
        consequence={`The profile is restricted and will not appear on the marketplace. The ${noun} is notified with your reason.`}
        confirmLabel="Reject profile"
        path={path}
        body={{ decision: 'reject' }}
        reasonLabel={`Reason shown to the ${noun}`}
        permission="users.review"
        disabledReason={disabledReason}
        successMessage="Rejected"
        destructive
      />
    </div>
  );
}

export function PermitReviewActions({ id, creatorName, status }: { id: string; creatorName: string; status: string }) {
  const path = `/v1/admin/permits/${id}/review`;
  const common = { path, permission: 'permits.review' as const, small: true };
  return (
    <div className="flex flex-wrap gap-1.5">
      {status !== 'verified' && (
        <ConfirmAction
          {...common}
          label="Verify"
          icon="approve"
          variant="primary"
          title={`Verify permit for ${creatorName}`}
          consequence="The permit is marked verified and the creator's profile shows a verified permit. Only verify after checking the document against the issuing authority."
          confirmLabel="Mark verified"
          body={{ decision: 'verify' }}
          reason="optional"
          successMessage="Permit verified"
        />
      )}
      <ConfirmAction
        {...common}
        label="Needs info"
        icon="help"
        title={`Ask ${creatorName} for more information`}
        consequence="The creator is asked to provide more information. Your note is shown to them."
        confirmLabel="Request information"
        body={{ decision: 'needs_information' }}
        reasonLabel="What is missing?"
        successMessage="Information requested"
      />
      <ConfirmAction
        {...common}
        label="Reject"
        icon="reject"
        variant="danger"
        title={`Reject permit for ${creatorName}`}
        consequence="The permit is rejected. The creator is notified with your reason."
        confirmLabel="Reject permit"
        body={{ decision: 'reject' }}
        reasonLabel="Reason shown to the creator"
        successMessage="Permit rejected"
        destructive
      />
      <ConfirmAction
        {...common}
        label="Mark expired"
        icon="clock"
        title={`Mark permit for ${creatorName} as expired`}
        consequence="The permit is marked expired and the verified permit badge is removed from the creator's profile."
        confirmLabel="Mark expired"
        body={{ decision: 'expire' }}
        reasonLabel="Note"
        successMessage="Marked expired"
      />
    </div>
  );
}

export function ContentReviewActions({ submissionId, dealReference, version, canPass }: { submissionId: string; dealReference: string; version: number; canPass: boolean }) {
  const common = { path: '/v1/admin/content/review', permission: 'content.review' as const, small: true };
  return (
    <div className="flex flex-wrap gap-1.5">
      <ConfirmAction
        {...common}
        label="Pass"
        icon="check"
        variant="primary"
        title={`Pass ${dealReference} v${version} to the business`}
        consequence="Platform pre-review passes. The deal moves to business review and the business is notified."
        confirmLabel="Pass to business"
        body={{ submissionId, decision: 'pass' }}
        reason="optional"
        disabledReason={canPass ? undefined : 'Only content waiting for platform review can be passed'}
        successMessage="Passed to business"
      />
      <ConfirmAction
        {...common}
        label="Flag"
        icon="flag"
        variant="danger"
        title={`Flag ${dealReference} v${version}`}
        consequence="The submission is marked as flagged by our team and the flag is added to the deal history."
        confirmLabel="Flag content"
        body={{ submissionId, decision: 'flag' }}
        reasonLabel="What is wrong?"
        successMessage="Content flagged"
      />
      <ConfirmAction
        {...common}
        label="Ask"
        icon="help"
        title={`Request clarification on ${dealReference} v${version}`}
        consequence="A clarification request from our team is added to the deal history."
        confirmLabel="Request clarification"
        body={{ submissionId, decision: 'request_clarification' }}
        reasonLabel="Question"
        successMessage="Clarification requested"
      />
    </div>
  );
}

export function UserStatusActions({ userId, name, status }: { userId: string; name: string; status: string }) {
  const path = `/v1/admin/users/${userId}/action`;
  return (
    <div className="flex flex-wrap gap-2">
      {status === 'active' && (
        <ConfirmAction
          label="Restrict"
          icon="alert"
          title={`Restrict ${name}`}
          consequence="The account and its profile are restricted: they stay signed in but are hidden from the marketplace and cannot start new deals."
          confirmLabel="Restrict account"
          path={path}
          body={{ action: 'restrict' }}
          permission="users.suspend"
          successMessage="Account restricted"
        />
      )}
      {status !== 'suspended' && status !== 'deleted' && (
        <ConfirmAction
          label="Suspend"
          icon="suspend"
          variant="danger"
          title={`Suspend ${name}`}
          consequence="The account is suspended and signed out of every device immediately. The person cannot sign in until restored."
          confirmLabel="Suspend account"
          path={path}
          body={{ action: 'suspend' }}
          permission="users.suspend"
          successMessage="Account suspended"
          destructive
        />
      )}
      {status !== 'deleted' && (
        <ConfirmAction
          label="Sign out everywhere"
          icon="alert"
          title={`Sign ${name} out of every device`}
          consequence="Every signed-in device for this person is ended now. The account stays active and they can sign in again with their password. Use this after a reported takeover. The reason is saved in the audit log."
          confirmLabel="Sign out of all devices"
          path={`/v1/admin/users/${userId}/sessions/revoke`}
          body={{}}
          permission="users.suspend"
          successMessage="Signed out of all devices"
          destructive
        />
      )}
      {(status === 'restricted' || status === 'suspended') && (
        <ConfirmAction
          label="Restore"
          icon="restore"
          variant="primary"
          title={`Restore ${name}`}
          consequence="The account and its profile return to active."
          confirmLabel="Restore account"
          path={path}
          body={{ action: 'restore' }}
          permission="users.suspend"
          successMessage="Account restored"
        />
      )}
    </div>
  );
}

export function LegalReviewActions({ type, id, name }: { type: 'business' | 'creator'; id: string; name: string }) {
  const path = type === 'business' ? `/v1/admin/businesses/${id}/review` : `/v1/admin/creators/${id}/identity-review`;
  const common = { path, permission: 'users.review' as const, small: true };
  return (
    <div className="flex flex-wrap gap-1.5">
      <ConfirmAction
        {...common}
        label="Verify"
        icon="approve"
        variant="primary"
        title={`Verify ${name}`}
        consequence={
          type === 'business'
            ? 'The business is marked verified and can pay for deals. Only verify after checking the licence number, name and expiry date against the licence copy and the issuing authority.'
            : 'The creator is marked identity-verified and can be paid. Only verify after checking the name and date of birth against the ID.'
        }
        confirmLabel="Mark verified"
        body={{ decision: 'approve' }}
        reason="optional"
        successMessage="Verified"
      />
      <ConfirmAction
        {...common}
        label="Reject"
        icon="reject"
        variant="danger"
        title={`Reject details for ${name}`}
        consequence="The details are rejected. Your reason is shown to them so they can fix it and submit again."
        confirmLabel="Reject"
        body={{ decision: 'reject' }}
        reasonLabel="What needs to change?"
        successMessage="Rejected"
      />
    </div>
  );
}
