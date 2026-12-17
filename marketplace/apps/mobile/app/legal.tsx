import { uaePassFlow } from '@/auth/uaePassFlow';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, ShieldCheck } from 'lucide-react-native';
import type { LegalProfileDTO, LegalStatus } from '@cm/shared';
import { ApiError, api, errorMessage } from '@/api';
import { qk, useLegal } from '@/api/queries';
import { useAuth } from '@/auth/AuthProvider';
import { Banner, Button, Card, ErrorState, Field, FieldLabel, LoadingState, OptionGroup, Row, Screen, StatusChip, Text, useToast } from '@/components';
import { CaptureTips } from '@/features/legal/CaptureTips';
import { DateField } from '@/features/legal/DateField';
import { DocumentUploadField } from '@/features/legal/DocumentUploadField';
import { validateIsoDate } from '@/lib/dates';
import { formatDate } from '@/lib/format';
import { colors, space, type Tone } from '@/theme';

const STATUS: Record<LegalStatus, [string, Tone, string]> = {
  not_submitted: ['Not submitted', 'warning', 'Add your details below. It takes a few minutes.'],
  pending: ['Being checked', 'info', 'We are checking your details. Most checks finish within minutes. If a person needs to look, it usually takes one working day.'],
  verified: ['Verified', 'success', 'Your details are verified. You are all set.'],
  rejected: ['Changes needed', 'danger', 'Something did not match. Fix the points below and submit again, or ask a person to review.'],
};

type Values = Record<string, string>;
type Uploads = Record<string, string | null>;

function Requirements({ legal }: { legal: LegalProfileDTO }) {
  const required = legal.requirements.filter((r) => r.required);
  const done = required.filter((r) => r.done).length;
  const pct = required.length ? Math.round((done / required.length) * 100) : 100;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
        <Text variant="bodyStrong">Your checklist</Text>
        <Text variant="small" muted>
          {done} of {required.length} required
        </Text>
      </Row>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: pct }}
        style={{ height: 6, borderRadius: 3, backgroundColor: colors.navy50, marginBottom: space.md, overflow: 'hidden' }}
      >
        <View style={{ width: `${pct}%`, height: 6, backgroundColor: colors.success }} />
      </View>
      <View style={{ gap: space.md }}>
        {legal.requirements.map((r) => {
          const Icon = r.done ? CheckCircle2 : Circle;
          return (
            <Row key={r.key} gap={space.md} style={{ alignItems: 'flex-start' }} accessibilityLabel={`${r.label}, ${r.done ? 'done' : r.required ? 'to do' : 'optional'}. ${r.why}`}>
              <Icon size={20} color={r.done ? colors.success : colors.borderStrong} style={{ marginTop: 2 }} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="body">
                  {r.label}
                  {r.required ? null : (
                    <Text variant="small" muted>
                      {'  '}Optional
                    </Text>
                  )}
                </Text>
                <Text variant="small" muted>
                  {r.why}
                </Text>
              </View>
            </Row>
          );
        })}
      </View>
    </Card>
  );
}

function IdCheckCard({ legal }: { legal: LegalProfileDTO }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!legal.idCheckAvailable || legal.status === 'verified') return null;
  const ready = legal.status !== 'not_submitted';
  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      const { url } = await api.post<{ url: string }>('/v1/legal/identity-session', {});
      await Linking.openURL(url);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Row gap={space.sm}>
        <ShieldCheck size={18} color={colors.navy800} />
        <Text variant="bodyStrong">Automatic ID check</Text>
      </Row>
      <Text variant="small" muted style={{ marginTop: space.sm }}>
        Scan your ID and take a live selfie in a secure page. The result usually arrives within a few minutes. Save your legal name and date of birth first.
      </Text>
      {error ? (
        <Text variant="small" color={colors.danger} style={{ marginTop: space.xs }}>
          {error}
        </Text>
      ) : null}
      <Button label="Start ID check" variant="secondary" size="sm" loading={busy} disabled={!ready} onPress={start} style={{ marginTop: space.md }} />
    </Card>
  );
}

function UaePassCard({ legal, onChanged }: { legal: LegalProfileDTO; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const u = legal.uaePass;
  const link = async () => {
    setError(null);
    setBusy(true);
    try {
      const { url, verifier } = await api.post<{ url: string; verifier: string }>('/v1/auth/uaepass/start', { purpose: 'link', channel: 'app' });
      await uaePassFlow.begin(verifier);
      await Linking.openURL(url);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const unlink = async () => {
    setBusy(true);
    try {
      await api.del('/v1/auth/uaepass/link');
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={space.sm}>
          <ShieldCheck size={18} color={colors.navy800} />
          <Text variant="bodyStrong">UAE PASS</Text>
        </Row>
        <StatusChip
          label={!u.available && !u.linked ? 'Not available yet' : u.linked ? (u.verified ? 'Linked, verified' : 'Linked, not verified') : 'Not linked'}
          tone={u.linked && u.verified ? 'success' : u.linked ? 'warning' : 'neutral'}
        />
      </Row>
      <Text variant="small" muted style={{ marginTop: space.sm }}>
        {!u.available && !u.linked
          ? 'Sign-in with UAE PASS opens once our onboarding with UAE PASS is complete. Until then, upload your ID below.'
          : u.linked && !u.verified
            ? 'Your UAE PASS account is not verified with an Emirates ID yet. Upgrade it in the UAE PASS app, or upload your ID below.'
            : u.linked
              ? 'Your identity was confirmed by UAE PASS. You can also use it to sign in.'
              : 'Link UAE PASS to confirm your identity without uploading an ID, and to sign in faster.'}
      </Text>
      {u.environment === 'staging' ? (
        <Text variant="small" muted style={{ marginTop: space.xs }}>
          Test environment: only UAE PASS test accounts work.
        </Text>
      ) : null}
      {error ? (
        <Text variant="small" color={colors.danger} style={{ marginTop: space.xs }}>
          {error}
        </Text>
      ) : null}
      {u.available && !u.linked ? <Button label="Link UAE PASS" variant="secondary" size="sm" loading={busy} onPress={link} style={{ marginTop: space.md }} /> : null}
      {u.linked ? <Button label="Unlink UAE PASS" variant="secondary" size="sm" loading={busy} onPress={unlink} style={{ marginTop: space.md }} /> : null}
    </Card>
  );
}

export default function LegalDetails() {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const q = useLegal(!!user);
  const legal = q.data;
  const [v, setV] = useState<Values>({});
  const [uploads, setUploads] = useState<Uploads>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // While a check is running, look again every few seconds so an automatic decision shows up at once.
  const pending = legal?.status === 'pending';
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void q.refetch(), 6000);
    return () => clearInterval(t);
  }, [pending, q]);

  const [asking, setAsking] = useState(false);
  const askForReview = async () => {
    setAsking(true);
    try {
      const next = await api.post<LegalProfileDTO>('/v1/legal/request-review', {});
      qc.setQueryData(qk.legal, next);
      toast('A person on our team will look at this.');
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setAsking(false);
    }
  };

  useEffect(() => {
    if (!legal || loaded) return;
    const b = legal.business;
    const c = legal.creator;
    setV(
      b
        ? { legalName: b.legalName ?? '', tradeLicenceNumber: b.tradeLicenceNumber ?? '', licenceAuthority: b.licenceAuthority ?? '', licenceExpiresOn: b.licenceExpiresOn ?? '', signatoryName: b.signatoryName ?? user?.fullName ?? '', signatoryRole: b.signatoryRole ?? '', trn: b.trn ?? '' }
        : { legalName: c?.legalName ?? '', dateOfBirth: c?.dateOfBirth ?? '', residency: c?.residency ?? 'resident', idType: c?.idType ?? 'emirates_id', licenceNumber: c?.licenceNumber ?? '', licenceAuthority: c?.licenceAuthority ?? '', licenceExpiresOn: c?.licenceExpiresOn ?? '', trn: c?.trn ?? '' },
    );
    setLoaded(true);
  }, [legal, loaded, user?.fullName]);

  const set = (k: string) => (text: string) => {
    setV((prev) => ({ ...prev, [k]: text }));
    setErrors((prev) => ({ ...prev, [k]: '' }));
  };
  const setUpload = (k: string) => (id: string | null) => {
    setUploads((prev) => ({ ...prev, [k]: id }));
    setErrors((prev) => ({ ...prev, [k]: '' }));
  };
  const onFile = (kind: string) => !!legal?.documents.some((d) => d.kind === kind);
  const text = (k: string) => (v[k]?.trim() ? v[k]!.trim() : null);

  const save = async () => {
    if (!legal) return;
    setFormError(null);
    setErrors({});
    setSaving(true);
    try {
      const body =
        legal.role === 'business'
          ? {
              legalName: v.legalName ?? '', tradeLicenceNumber: v.tradeLicenceNumber ?? '', licenceAuthority: v.licenceAuthority ?? '', licenceExpiresOn: v.licenceExpiresOn ?? '',
              signatoryName: v.signatoryName ?? '', signatoryRole: text('signatoryRole'), trn: text('trn'),
              licenceUploadId: uploads.licenceUploadId ?? undefined, signatoryIdUploadId: uploads.signatoryIdUploadId ?? null, vatCertificateUploadId: uploads.vatCertificateUploadId ?? null,
            }
          : {
              legalName: v.legalName ?? '', dateOfBirth: v.dateOfBirth ?? '', residency: v.residency, idType: v.idType, idUploadId: uploads.idUploadId ?? null,
              licenceNumber: text('licenceNumber'), licenceAuthority: text('licenceAuthority'), licenceExpiresOn: text('licenceExpiresOn'), licenceUploadId: uploads.licenceUploadId ?? null, trn: text('trn'),
            };
      const early: Record<string, string> = {};
      if (legal.role === 'business') {
        const e = validateIsoDate(v.licenceExpiresOn ?? '', 'future');
        if (!v.licenceExpiresOn) early.licenceExpiresOn = 'Enter the expiry date shown on the licence';
        else if (e) early.licenceExpiresOn = e;
        if (v.trn?.trim() && !/^\d{15}$/.test(v.trn.trim())) early.trn = 'A TRN has exactly 15 digits';
      } else {
        const e = validateIsoDate(v.dateOfBirth ?? '', { minAge: 18 });
        if (!v.dateOfBirth) early.dateOfBirth = 'Enter your date of birth as shown on your ID';
        else if (e) early.dateOfBirth = e;
      }
      if (Object.keys(early).length) {
        setErrors(early);
        setFormError('Check the highlighted fields.');
        return;
      }
      if (legal.role === 'business' && !uploads.licenceUploadId) {
        // The API needs a file id for each submission; the licence copy is the one document that is always required.
        setErrors({ licenceUploadId: onFile('trade_licence') ? 'Add the licence copy again to confirm these details' : 'Add a copy of the trade licence' });
        return;
      }
      if (legal.role === 'creator' && text('permitNumber')) {
        if (!uploads.permitUploadId) {
          setErrors({ documentUploadId: 'Add a copy of the permit' });
          return;
        }
        await api.post('/v1/creator/permit', { hasPermit: true, permitNumber: text('permitNumber'), expiresOn: text('permitExpiresOn'), documentUploadId: uploads.permitUploadId });
      }
      const next = await api.put<LegalProfileDTO>(legal.role === 'business' ? '/v1/business/legal' : '/v1/creator/legal', body);
      qc.setQueryData(qk.legal, next);
      setUploads({});
      setLoaded(false);
      if (next.status === 'verified') {
        toast('Verified. You are all set.');
        if (router.canGoBack()) router.back();
      } else if (next.status === 'rejected') {
        toast('We found points to fix. See the details below.');
      } else {
        toast('Sent. We are checking now and will notify you.');
      }
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
      setFormError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  // Everything marked required must be filled in before the form can be sent.
  const missing: string[] = [];
  if (legal) {
    const has = (k: string) => !!v[k]?.trim();
    if (legal.role === 'business') {
      if (!has('legalName')) missing.push('legal name');
      if (!has('tradeLicenceNumber')) missing.push('trade licence number');
      if (!has('licenceAuthority')) missing.push('who issued the licence');
      if (!has('licenceExpiresOn') || validateIsoDate(v.licenceExpiresOn ?? '', 'future')) missing.push('licence expiry date');
      if (!uploads.licenceUploadId) missing.push('file of the trade licence');
      if (!has('signatoryName')) missing.push('authorised signatory');
      if (has('trn') && !/^\d{15}$/.test(v.trn!.trim())) missing.push('a valid 15 digit TRN');
      if (has('trn') && !uploads.vatCertificateUploadId && !onFile('vat_certificate')) missing.push('VAT certificate');
    } else {
      if (!has('legalName')) missing.push('legal name');
      if (!has('dateOfBirth') || validateIsoDate(v.dateOfBirth ?? '', { minAge: 18 })) missing.push('date of birth (18 or older)');
      if (!(v.idType === 'uae_pass' && legal.uaePass.verified) && !uploads.idUploadId) missing.push('photo of your ID');
      if (has('permitNumber') && !uploads.permitUploadId) missing.push('copy of the permit');
    }
  }
  const locked = legal?.role === 'business' && legal.status === 'not_submitted';
  const title = user?.role === 'business' ? 'Business verification' : 'Identity and licences';
  return (
    <Screen
      refreshing={q.isRefetching}
      onRefresh={() => q.refetch()}
      footer={
        legal ? (
          <View style={{ gap: space.xs }}>
            {missing.length ? (
              <Text variant="small" muted testID="legal-missing">
                Still needed: {missing.join(', ')}.
              </Text>
            ) : null}
            <Button label={legal.status === 'not_submitted' ? 'Submit for checking' : 'Save and submit again'} onPress={save} loading={saving} disabled={missing.length > 0} testID="legal-submit" />
          </View>
        ) : undefined
      }
    >
      <Stack.Screen options={{ title, headerBackVisible: !locked, gestureEnabled: !locked }} />
      {q.isLoading ? (
        <LoadingState rows={4} />
      ) : q.isError || !legal ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <View style={{ gap: space.lg }}>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="bodyStrong">Status</Text>
              <StatusChip label={STATUS[legal.status][0]} tone={STATUS[legal.status][1]} />
            </Row>
            <Text variant="small" muted style={{ marginTop: space.sm }}>
              {STATUS[legal.status][2]}
              {legal.submittedAt && legal.status === 'pending' ? ` Submitted ${formatDate(legal.submittedAt)}.` : ''}
            </Text>
          </Card>
          {legal.reviewNote ? (
            <Banner
              tone={legal.status === 'rejected' ? 'danger' : 'info'}
              title={legal.status === 'rejected' ? 'What to fix' : 'Note'}
              body={legal.reviewNote
                .split(/(?<=[.!?])\s+/)
                .filter(Boolean)
                .map((x) => `\u2022 ${x}`)
                .join('\n')}
            />
          ) : null}
          {legal.status === 'rejected' ? <Button label="Ask a person to review" variant="secondary" loading={asking} onPress={askForReview} testID="legal-ask-review" /> : null}
          {legal.blocks.map((b) => (
            <Banner key={b} tone="info" body={b} />
          ))}
          <Requirements legal={legal} />
          <UaePassCard legal={legal} onChanged={() => q.refetch()} />
          <IdCheckCard legal={legal} />
          <CaptureTips />

          {legal.role === 'business' ? (
            <View style={{ gap: space.md }}>
              <Text variant="heading" accessibilityRole="header">
                Trade licence
              </Text>
              <Field label="Legal name" hint="Exactly as written on the trade licence." value={v.legalName ?? ''} onChangeText={set('legalName')} error={errors.legalName} testID="legal-name" />
              <Field label="Trade licence number" value={v.tradeLicenceNumber ?? ''} onChangeText={set('tradeLicenceNumber')} error={errors.tradeLicenceNumber} autoCapitalize="characters" testID="legal-licence-number" />
              <Field label="Issued by" hint="For example Dubai Department of Economy and Tourism, or a free zone such as DMCC." value={v.licenceAuthority ?? ''} onChangeText={set('licenceAuthority')} error={errors.licenceAuthority} testID="legal-authority" />
              <DateField label="Licence expiry date" rule="future" hint="As shown on the licence. Type the numbers, dashes are added for you." value={v.licenceExpiresOn ?? ''} onChangeText={set('licenceExpiresOn')} error={errors.licenceExpiresOn} testID="legal-expiry" />
              <DocumentUploadField label="Copy of the trade licence" onFile={onFile('trade_licence')} uploadedUploadId={uploads.licenceUploadId ?? null} onUploaded={setUpload('licenceUploadId')} error={errors.licenceUploadId} />
              <Text variant="heading" accessibilityRole="header" style={{ marginTop: space.sm }}>
                Authorised signatory
              </Text>
              <Field label="Full name" hint="The person allowed to agree deals for the business." value={v.signatoryName ?? ''} onChangeText={set('signatoryName')} error={errors.signatoryName} testID="legal-signatory" />
              <Field label="Role" optional value={v.signatoryRole ?? ''} onChangeText={set('signatoryRole')} error={errors.signatoryRole} />
              <DocumentUploadField label="Emirates ID or passport" optional hint="Speeds up checking. Not needed when a verified UAE PASS account is linked." onFile={onFile('signatory_id')} uploadedUploadId={uploads.signatoryIdUploadId ?? null} onUploaded={setUpload('signatoryIdUploadId')} error={errors.signatoryIdUploadId} />
              <Text variant="heading" accessibilityRole="header" style={{ marginTop: space.sm }}>
                VAT
              </Text>
              <Field label="Tax Registration Number (TRN)" optional hint="15 digits. Only if the business is registered for VAT." value={v.trn ?? ''} onChangeText={set('trn')} error={errors.trn} keyboardType="number-pad" />
              <DocumentUploadField label="VAT certificate" optional hint="Needed when you enter a TRN." onFile={onFile('vat_certificate')} uploadedUploadId={uploads.vatCertificateUploadId ?? null} onUploaded={setUpload('vatCertificateUploadId')} error={errors.vatCertificateUploadId} />
            </View>
          ) : (
            <View style={{ gap: space.md }}>
              <Text variant="heading" accessibilityRole="header">
                Identity
              </Text>
              <Field label="Legal name" hint="As written on your ID. Payouts go to this person." value={v.legalName ?? ''} onChangeText={set('legalName')} error={errors.legalName} testID="legal-name" />
              <DateField label="Date of birth" rule={{ minAge: 18 }} hint="As shown on your ID. Type the numbers, dashes are added for you." value={v.dateOfBirth ?? ''} onChangeText={set('dateOfBirth')} error={errors.dateOfBirth} testID="legal-dob" />
              <View style={{ gap: space.xs }}>
                <FieldLabel label="Do you live in the UAE?" error={errors.residency} />
                <OptionGroup options={[{ value: 'resident', label: 'UAE resident' }, { value: 'visitor', label: 'Visitor' }]} value={v.residency} onChange={(x) => set('residency')(x as string)} />
                {v.residency === 'visitor' ? (
                  <Text variant="small" muted>
                    Visitors need a visiting advertiser permit arranged through a licensed agency before posting advertising in the UAE.
                  </Text>
                ) : null}
              </View>
              <View style={{ gap: space.xs }}>
                <FieldLabel label="Proof of identity" error={errors.idType} />
                <OptionGroup
                  options={[{ value: 'emirates_id', label: 'Emirates ID' }, { value: 'passport', label: 'Passport' }, ...(legal.uaePass.verified ? [{ value: 'uae_pass', label: 'UAE PASS' }] : [])]}
                  value={v.idType}
                  onChange={(x) => set('idType')(x as string)}
                />
              </View>
              {v.idType !== 'uae_pass' ? (
                <DocumentUploadField label={v.idType === 'passport' ? 'Passport photo page' : 'Emirates ID, front'} onFile={onFile('identity')} uploadedUploadId={uploads.idUploadId ?? null} onUploaded={setUpload('idUploadId')} error={errors.idUploadId} />
              ) : null}
              <Text variant="heading" accessibilityRole="header" style={{ marginTop: space.sm }}>
                Advertiser permit
              </Text>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text variant="small" muted style={{ flex: 1 }}>
                  UAE rules require a permit to post advertising on social media, paid or unpaid.
                </Text>
                <StatusChip label={legal.creator?.permitStatus === 'verified' ? 'Verified' : legal.creator?.permitStatus === 'pending' ? 'Being checked' : 'Not added'} tone={legal.creator?.permitStatus === 'verified' ? 'success' : legal.creator?.permitStatus === 'pending' ? 'info' : 'warning'} />
              </Row>
              <Field label="Permit number" optional hint="Leave empty if you do not have a permit yet." value={v.permitNumber ?? ''} onChangeText={set('permitNumber')} error={errors.permitNumber} autoCapitalize="characters" testID="legal-permit-number" />
              <DateField label="Permit expiry date" optional rule="future" value={v.permitExpiresOn ?? ''} onChangeText={set('permitExpiresOn')} error={errors.expiresOn} />
              <DocumentUploadField label="Copy of the permit" optional purpose="permit_document" hint="Needed when you enter a permit number." uploadedUploadId={uploads.permitUploadId ?? null} onUploaded={setUpload('permitUploadId')} error={errors.documentUploadId} />
              <Text variant="heading" accessibilityRole="header" style={{ marginTop: space.sm }}>
                Trade licence or freelance permit
              </Text>
              <Field label="Licence number" optional value={v.licenceNumber ?? ''} onChangeText={set('licenceNumber')} error={errors.licenceNumber} autoCapitalize="characters" />
              <Field label="Issued by" optional value={v.licenceAuthority ?? ''} onChangeText={set('licenceAuthority')} error={errors.licenceAuthority} />
              <DateField label="Expiry date" optional rule="future" value={v.licenceExpiresOn ?? ''} onChangeText={set('licenceExpiresOn')} error={errors.licenceExpiresOn} />
              <DocumentUploadField label="Copy of the licence" optional onFile={onFile('freelance_licence')} uploadedUploadId={uploads.licenceUploadId ?? null} onUploaded={setUpload('licenceUploadId')} error={errors.licenceUploadId} />
              <Field label="Tax Registration Number (TRN)" optional hint="15 digits. Only if you are registered for VAT." value={v.trn ?? ''} onChangeText={set('trn')} error={errors.trn} keyboardType="number-pad" />
            </View>
          )}
          {formError ? <Banner tone="danger" body={formError} /> : null}
          <Text variant="small" muted>
            Your documents are private and sent over an encrypted connection. Only you and our verification team can open them, and every time one is opened it is logged.
          </Text>
        </View>
      )}
    </Screen>
  );
}
