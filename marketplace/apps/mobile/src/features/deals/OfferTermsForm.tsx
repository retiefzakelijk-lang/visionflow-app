import { useState } from 'react';
import { View } from 'react-native';
import { Controller, type UseFormReturn } from 'react-hook-form';
import { ImagePlus, X } from 'lucide-react-native';
import { DELIVERABLE_LABELS, DELIVERABLE_TYPES, PLATFORMS, PLATFORM_LABELS } from '@cm/shared';
import { errorMessage } from '@/api/errors';
import { Banner, Button, Card, Field, FieldLabel, IconButton, OptionGroup, Row, Section, Text } from '@/components';
import type { OfferFormField, OfferFormValues } from '@/lib/offerForm';
import { pickMedia } from '@/lib/pickers';
import { uploadFile } from '@/lib/upload';
import { space } from '@/theme';

type Form = UseFormReturn<OfferFormValues>;

function TextField({
  form,
  name,
  label,
  hint,
  optional,
  multiline,
  numeric,
  prefix,
  suffix,
  placeholder,
}: {
  form: Form;
  name: Exclude<OfferFormField, 'brandAssetUploadIds' | 'packageId' | 'platform' | 'deliverableType' | 'deliveryMode'>;
  label: string;
  hint?: string;
  optional?: boolean;
  multiline?: boolean;
  numeric?: 'int' | 'decimal';
  prefix?: string;
  suffix?: string;
  placeholder?: string;
}) {
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <Field
          label={label}
          hint={hint}
          optional={optional}
          multiline={multiline}
          prefix={prefix}
          suffix={suffix}
          placeholder={placeholder}
          value={field.value}
          onChangeText={field.onChange}
          onBlur={field.onBlur}
          error={fieldState.error?.message}
          keyboardType={numeric === 'int' ? 'number-pad' : numeric === 'decimal' ? 'decimal-pad' : 'default'}
          testID={`offer-${name}`}
        />
      )}
    />
  );
}

/**
 * All offer terms fields (spec §7.3). Shared by the offer builder (business) and counter-offers
 * (both roles). Brand asset upload is business-only.
 */
export function OfferTermsForm({ form, role, priceHint }: { form: Form; role: 'business' | 'creator'; priceHint?: string }) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const assets = form.watch('brandAssetUploadIds');

  const addAsset = async () => {
    setUploadError(null);
    const files = await pickMedia('images', { multiple: true, limit: 5 });
    if (files === 'denied') {
      setUploadError('Allow photo access in Settings to attach brand assets.');
      return;
    }
    if (!files.length) return;
    setUploading(true);
    try {
      const ids: string[] = [];
      for (const f of files) ids.push((await uploadFile(f, 'brand_asset')).uploadId);
      form.setValue('brandAssetUploadIds', [...form.getValues('brandAssetUploadIds'), ...ids].slice(0, 10));
    } catch (e) {
      setUploadError(errorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={{ gap: space.xxl }}>
      <Section title="Deliverable">
        <View style={{ gap: space.xs }}>
          <FieldLabel label="Platform" />
          <Controller
            control={form.control}
            name="platform"
            render={({ field }) => (
              <OptionGroup options={PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))} value={field.value} onChange={(v) => field.onChange(v)} />
            )}
          />
        </View>
        <View style={{ gap: space.xs }}>
          <FieldLabel label="Content type" />
          <Controller
            control={form.control}
            name="deliverableType"
            render={({ field }) => (
              <OptionGroup options={DELIVERABLE_TYPES.map((d) => ({ value: d, label: DELIVERABLE_LABELS[d] }))} value={field.value} onChange={(v) => field.onChange(v)} />
            )}
          />
        </View>
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <TextField form={form} name="quantity" label="Quantity" numeric="int" />
          </View>
          <View style={{ flex: 1 }}>
            <TextField form={form} name="maxDurationSeconds" label="Max length" suffix="sec" optional numeric="int" />
          </View>
        </Row>
        <View style={{ gap: space.xs }}>
          <FieldLabel label="Posting requirement" />
          <Controller
            control={form.control}
            name="deliveryMode"
            render={({ field }) => (
              <OptionGroup
                options={[
                  { value: 'posted', label: "Posted on creator's channel" },
                  { value: 'ugc_only', label: 'UGC only (delivered, not posted)' },
                ]}
                value={field.value}
                onChange={(v) => field.onChange(v)}
              />
            )}
          />
        </View>
      </Section>

      <Section title="Timing and revisions">
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <TextField form={form} name="deadlineDays" label="Deadline" suffix="days" numeric="int" hint="Counted from payment confirmation" />
          </View>
          <View style={{ flex: 1 }}>
            <TextField form={form} name="revisionsIncluded" label="Revisions" numeric="int" hint="0 to 5" />
          </View>
        </Row>
      </Section>

      <Section title="Brief" subtitle="These items become the review checklist for the content.">
        <TextField form={form} name="productDetails" label="Product or service details" optional multiline />
        <TextField form={form} name="brandTags" label="Accounts to tag" optional placeholder="palmandbean" hint="Separate with commas" />
        <TextField form={form} name="hashtags" label="Required hashtags" optional placeholder="dubaieats, brunch" hint="Separate with commas" />
        <TextField form={form} name="captionRequirements" label="Required caption wording" optional multiline />
        <TextField form={form} name="disclosureText" label="Disclosure wording" optional hint="Use the wording approved for your business, for example #ad." />
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <TextField form={form} name="promoCode" label="Offer code" optional />
          </View>
          <View style={{ flex: 1 }}>
            <TextField form={form} name="logoWithinSeconds" label="Logo within" suffix="sec" optional numeric="int" />
          </View>
        </Row>
        <TextField form={form} name="prohibitedContent" label="Prohibited claims or content" optional multiline />
        <TextField form={form} name="locationDetails" label="Location and attendance" optional multiline hint="For in-person visits: address, dates and times." />
        <TextField form={form} name="additionalInstructions" label="Additional instructions" optional multiline />
        {role === 'business' ? (
          <View style={{ gap: space.sm }}>
            <FieldLabel label="Brand assets" optional />
            {uploadError ? <Banner tone="danger" body={uploadError} /> : null}
            {assets.length ? (
              <Card tone="muted">
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text variant="small">
                    {assets.length} file{assets.length === 1 ? '' : 's'} attached
                  </Text>
                  <IconButton icon={X} label="Remove brand assets" onPress={() => form.setValue('brandAssetUploadIds', [])} />
                </Row>
              </Card>
            ) : null}
            <Button label={uploading ? 'Uploading…' : 'Add logo or images'} icon={ImagePlus} variant="secondary" size="sm" loading={uploading} onPress={addAsset} />
          </View>
        ) : null}
      </Section>

      <Section title="Usage rights">
        <TextField form={form} name="usageRights" label="How the content may be used" multiline placeholder="Organic use on brand channels" />
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <TextField form={form} name="usageRightsDays" label="Usage period" suffix="days" optional numeric="int" />
          </View>
        </Row>
        <TextField form={form} name="exclusivity" label="Exclusivity" optional multiline hint="State the scope and dates explicitly, or leave empty for none." />
      </Section>

      <Section title="Price">
        <TextField
          form={form}
          name="price"
          label={role === 'business' ? 'Your offer' : 'Your price'}
          prefix="AED"
          numeric="decimal"
          hint={priceHint}
        />
        <TextField form={form} name="message" label="Message" optional multiline placeholder={role === 'business' ? 'Add context for the creator' : 'Explain your counter-offer'} />
      </Section>
    </View>
  );
}
