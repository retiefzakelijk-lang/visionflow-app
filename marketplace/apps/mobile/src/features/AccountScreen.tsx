import { View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Bell,
  BadgeCheck,
  Briefcase,
  FileText,
  HelpCircle,
  Heart,
  KeyRound,
  Smartphone,
  LifeBuoy,
  LineChart,
  LogOut,
  Trash2,
  Download,
  MessageSquare,
  Package,
  Images,
  Settings2,
  Shield,
  UserRound,
  Wallet,
} from 'lucide-react-native';
import { useAuth } from '@/auth/AuthProvider';
import { Avatar, Card, ListRow, Section, StatusChip, Text, useConfirm, Row } from '@/components';
import { SocialLinks } from '@/features/SocialLinks';
import { initialsOf } from '@/features/TabHeader';
import { humanize } from '@/lib/format';
import { colors, space, type Tone } from '@/theme';

function statusTone(status: string): Tone {
  if (status === 'active' || status === 'verified' || status === 'approved' || status === 'enabled') return 'success';
  if (status === 'suspended' || status === 'rejected' || status === 'restricted') return 'danger';
  return 'warning';
}

/** Account and settings. Business reaches it from the avatar; creators via the Profile tab. */
export function AccountScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const confirm = useConfirm();
  if (!user) return null;
  const name = user.business?.name ?? user.creator?.displayName ?? user.fullName;
  const avatar = user.business?.logoUrl ?? user.creator?.avatarUrl ?? null;
  const profileStatus = user.business?.status ?? user.creator?.status ?? null;

  const onSignOut = async () => {
    const ok = await confirm({ title: 'Sign out?', body: 'You will need your email and password to sign back in.', confirmLabel: 'Sign out', destructive: true });
    if (ok) await signOut();
  };

  return (
    <View style={{ gap: space.xl }}>
      <Card>
        <Row gap={space.md}>
          <Avatar uri={avatar} initials={initialsOf(name)} size={56} label={name} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="heading" numberOfLines={1}>
              {name}
            </Text>
            <Text variant="small" muted numberOfLines={1}>
              {user.email}
            </Text>
            {profileStatus ? (
              <View style={{ flexDirection: 'row', marginTop: space.xs }}>
                <StatusChip label={humanize(profileStatus)} tone={statusTone(profileStatus)} />
              </View>
            ) : null}
          </View>
        </Row>
      </Card>

      {user.role === 'business' ? (
        <Section title="Business">
          <Card padded={false}>
            <ListRow icon={Briefcase} label="Business profile" detail="Name, category and location" onPress={() => router.push('/onboarding/business-details?edit=1')} />
            <ListRow icon={Settings2} label="Marketing preferences" detail="Goals, budget and platforms" onPress={() => router.push('/onboarding/business-preferences?edit=1')} />
            <ListRow icon={BadgeCheck} label="Business verification" detail="Trade licence, signatory and VAT" onPress={() => router.push('/legal')} />
            <ListRow icon={Heart} label="Saved creators" onPress={() => router.push('/saved')} />
          </Card>
        </Section>
      ) : (
        <Section title="Creator profile">
          <Card padded={false}>
            <ListRow icon={BadgeCheck} label="Profile overview" detail="Review status and checklist" onPress={() => router.push('/onboarding/creator')} />
            <ListRow icon={UserRound} label="Profile details" onPress={() => router.push('/onboarding/creator-profile?edit=1')} />
            <ListRow icon={Shield} label="Identity and licences" detail="ID, advertiser permit and licence" onPress={() => router.push('/legal')} />
            <ListRow icon={LineChart} label="Social accounts" onPress={() => router.push('/onboarding/creator-socials')} />
            <ListRow icon={Images} label="Portfolio" onPress={() => router.push('/onboarding/creator-portfolio')} />
            <ListRow icon={Package} label="Packages" onPress={() => router.push('/onboarding/creator-packages')} />
            <ListRow
              icon={Wallet}
              label="Payout account"
              detail={user.creator ? humanize(user.creator.payoutStatus) : undefined}
              onPress={() => router.push('/onboarding/payout')}
            />
          </Card>
        </Section>
      )}

      <Section title="Activity">
        <Card padded={false}>
          <ListRow icon={MessageSquare} label="Messages" onPress={() => router.push('/messages')} />
          <ListRow icon={Bell} label="Notification settings" detail="Push and email choices" onPress={() => router.push('/notification-settings')} />
          <ListRow icon={Bell} label="Notifications" onPress={() => router.push('/notifications')} />
          <ListRow icon={LifeBuoy} label="Support tickets" onPress={() => router.push('/support')} />
          <ListRow icon={HelpCircle} label="Help centre" onPress={() => router.push('/help')} />
        </Card>
      </Section>

      <Section title="Security">
        <Card padded={false}>
          <ListRow icon={KeyRound} label="Change password" onPress={() => router.push('/change-password' as never)} />
          <ListRow icon={Smartphone} label="Signed-in devices" detail="See and sign out devices" onPress={() => router.push('/sessions' as never)} />
          <ListRow icon={Download} label="Download my data" detail="A copy of your personal data" onPress={() => router.push('/download-data' as never)} />
        </Card>
      </Section>

      <Section title="Legal">
        <Card padded={false}>
          <ListRow icon={FileText} label="Terms of service" onPress={() => router.push({ pathname: '/legal-document', params: { kind: 'terms' } } as never)} />
          <ListRow icon={Shield} label="Privacy policy" onPress={() => router.push({ pathname: '/legal-document', params: { kind: 'privacy' } } as never)} />
          <ListRow icon={FileText} label="Payment terms" onPress={() => router.push({ pathname: '/legal-document', params: { kind: 'payment_terms' } } as never)} />
        </Card>
      </Section>

      <View style={{ alignItems: 'center' }}>
        <SocialLinks />
      </View>
      <Card padded={false}>
        <ListRow icon={LogOut} label="Sign out" destructive onPress={onSignOut} />
        <ListRow icon={Trash2} label="Delete account" destructive onPress={() => router.push('/delete-account' as never)} />
      </Card>
      <Text variant="caption" muted align="center" style={{ color: colors.textSecondary }}>
        Signed in as {user.email}
      </Text>
    </View>
  );
}
