import { useEffect, useRef, useState, type ComponentRef } from 'react';
import AccountGate from '../../components/AccountGate';
import { useAuth } from '../../lib/auth-context';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, IconButton, Text, TextInput } from '../../components/ui';
import { Landmark, Megaphone, MessageCircle, RotateCcw, ScrollText, Send, Users, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AiResponseDetails from '../../components/AiResponseDetails';
import FormattedAiResponse from '../../components/FormattedAiResponse';
import { HelperPending, ResponseFade, useHelperMotionAllowed } from '../../components/HelperResponseMotion';
import DetailSelector from '../../components/DetailSelector';
import type { DetailLevel } from '../../lib/ai-detail';
import { aiMode, aiNotice, askCivicHelper, liveAiEnabled } from '../../services/ai';
import { ApiError } from '../../services/client-api';
import { colors, layout, radii, shadows, spacing } from '../../theme';
import type { AskCompanionResponse } from '../../types';

type HelperMessage = {
  id: string;
  role: 'user' | 'notice';
  text: string;
  time: string;
  result?: AskCompanionResponse;
  retryText?: string;
};

const NOT_CONNECTED_MESSAGE = 'Thanks for sharing your question. Civic Helper is not connected to an AI service yet, so nothing was sent. Your message stays on this device.';

const suggestions = [
  { label: 'Explain a current civic issue', Icon: ScrollText },
  { label: 'How does my state government work?', Icon: Landmark },
  { label: 'Who represents my community?', Icon: Users },
  { label: 'How can I advocate for change?', Icon: Megaphone },
];

const formatTime = (date: Date) => date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function CivicHelperScreen() {
  const { session } = useAuth();
  return <AccountGate feature="Civic Helper" fill enabled={liveAiEnabled}>
    <CivicHelperConversation key={session?.user.id ?? 'guest'} />
  </AccountGate>;
}

function CivicHelperConversation() {
  const { session, loading: authLoading } = useAuth();
  const needsSignIn = liveAiEnabled && aiMode !== 'fixture' && !session;
  useEffect(() => {
    if (!liveAiEnabled && Platform.OS === 'web' && ['voicepulse.us', 'www.voicepulse.us'].includes(window.location.hostname)) {
      window.location.replace('https://helper.voicepulse.us/helper');
    }
  }, []);
  const insets = useSafeAreaInsets();
  const motionAllowed = useHelperMotionAllowed();
  const conversationScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const followConversation = useRef(true);
  const scrollToLatestQuestion = useRef(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<HelperMessage[]>([]);

  const [sending, setSending] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [detailLevel, setDetailLevel] = useState<DetailLevel>('standard');
  const canSend = draft.trim().length > 0 && !sending && !needsSignIn && !authLoading;

  const handleSend = async () => {
    const text = draft.trim();
    if (!canSend) {
      return;
    }

    const now = new Date();
    followConversation.current = true;
    scrollToLatestQuestion.current = true;
    const userMessage: HelperMessage = { id: `${now.getTime()}-user`, role: 'user', text, time: formatTime(now) };
    setMessages((current) => {
      const next = [...current, userMessage];
      if (!liveAiEnabled && !current.some((message) => message.role === 'notice')) {
        next.push({ id: `${now.getTime()}-notice`, role: 'notice', text: NOT_CONNECTED_MESSAGE, time: formatTime(now) });
      }
      return next;
    });
    setDraft('');
    if (!liveAiEnabled) return;
    setSending(true);
    try {
      const history = messages.filter((message) => message.role === 'user' || message.result)
        .slice(-6).map((message) => ({ role: message.role === 'user' ? 'user' as const : 'assistant' as const, content: message.text.slice(0, 1500) }));
      const result = await askCivicHelper(text, undefined, history, detailLevel);
      setMessages((current) => [...current, {
        id: `${now.getTime()}-answer`, role: 'notice', text: result.answer, result, time: formatTime(new Date()),
      }]);
    } catch (error) {
      setMessages((current) => [...current, {
        id: `${now.getTime()}-error`, role: 'notice',
        text: error instanceof Error ? error.message : 'Civic Helper is unavailable.',
        retryText: error instanceof ApiError && error.status >= 500 ? text : undefined,
        time: formatTime(new Date()),
      }]);
    } finally {
      setSending(false);
    }
  };

  const handleNewConversation = () => {
    setMessages([]);
    setDraft('');
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.innerWidth}>
        <ScrollView
          ref={conversationScroll}
          style={styles.conversation}
          contentContainerStyle={styles.conversationContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={32}
          onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
            followConversation.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 72;
          }}
          onContentSizeChange={() => {
            if (scrollToLatestQuestion.current || (sending && followConversation.current)) {
              scrollToLatestQuestion.current = false;
              conversationScroll.current?.scrollToEnd({ animated: false });
            }
          }}
        >
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <MessageCircle size={26} color={colors.primary} />
          </View>
          <View style={styles.headerText}>
            <View style={styles.titleRow}>
              <Text variant="headlineSmall" style={styles.heading}>Civic Helper</Text>
              <View style={styles.statusChip}>
                <Text style={styles.statusChipText}>{aiMode === 'pilot' ? 'AI pilot' : 'Preview'}</Text>
              </View>
            </View>
            <Text style={styles.subtitle}>{liveAiEnabled ? aiNotice : 'AI answers are available in the invite-only pilot.'}</Text>
            {!liveAiEnabled ? <Button mode="contained" onPress={() => void Linking.openURL('https://helper.voicepulse.us/helper')}>Open AI Civic Helper</Button> : null}
          </View>
        </View>


          {messages.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Card.Content style={styles.emptyContent}>
                <Text variant="titleLarge" style={styles.emptyTitle}>{liveAiEnabled ? 'Ask a civic question' : 'Preview a civic question'}</Text>
                <Text style={styles.emptyText}>Choose a suggested question or type your own.</Text>
                <Text style={styles.suggestionLabel}>Sample questions</Text>
                <View style={styles.suggestionGrid}>
                  {suggestions.map(({ label, Icon }) => (
                    <Pressable
                      key={label}
                      accessibilityRole="button"
                      accessibilityLabel={`Use suggestion: ${label}`}
                      onPress={() => setDraft(label)}
                      style={({ pressed }) => [styles.suggestionChip, pressed && styles.suggestionChipPressed]}
                    >
                      <Icon size={24} color={colors.primary} />
                      <Text style={styles.suggestionText}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
                {liveAiEnabled ? null : <Text style={styles.prototypeNote}>Suggestions fill the composer below.</Text>}
              </Card.Content>
            </Card>
          ) : (
            <>
              {messages.map((message) => (
                <View key={message.id} style={message.role === 'user' ? styles.userRow : styles.noticeRow}>
                  <View style={message.role === 'user' ? styles.userBubble : styles.noticeBubble}>
                    {message.role === 'notice' ? <Text style={styles.noticeLabel}>CIVIC HELPER</Text> : null}
                    {message.role === 'user' ? <Text style={styles.userText}>{message.text}</Text>
                      : <FormattedAiResponse text={message.text} animate={message.result ? motionAllowed : undefined} />}
                    {message.result ? <ResponseFade enabled={motionAllowed} order={6}><AiResponseDetails result={message.result} /></ResponseFade> : null}
                    {message.retryText ? <Button disabled={sending} onPress={() => setDraft(message.retryText!)}>Use question again</Button> : null}
                    <Text style={message.role === 'user' ? styles.userTime : styles.noticeTime}>{message.time}</Text>
                  </View>
                </View>
              ))}
              {sending ? (
                <View style={styles.noticeRow}>
                  <View style={styles.noticeBubble}>
                    <Text style={styles.noticeLabel}>CIVIC HELPER</Text>
                    <HelperPending motionAllowed={motionAllowed} />
                  </View>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>

        <View style={[styles.composerArea, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
          <View style={styles.composerTools}>
          {liveAiEnabled ? <Button compact accessibilityState={{ expanded: showOptions }} onPress={() => setShowOptions((value) => !value)}>Response options</Button> : null}
          {messages.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Start a new conversation"
              onPress={handleNewConversation}
              disabled={sending}
              style={({ pressed }) => [styles.newConversation, pressed && styles.suggestionChipPressed]}
            >
              <RotateCcw size={22} color={colors.primary} />
              <Text style={styles.newConversationText}>New conversation</Text>
            </Pressable>
          ) : null}
          </View>
          {liveAiEnabled && showOptions ? <DetailSelector value={detailLevel} onChange={setDetailLevel} disabled={sending} /> : null}
          <View style={styles.composer}>
            <TextInput
              mode="outlined"
              placeholder="Ask a civic question…"
              value={draft}
              onChangeText={setDraft}
              maxLength={2_000}
              multiline
              accessibilityLabel="Civic question message input"
              style={styles.input}
              contentStyle={{ minHeight: 48, maxHeight: 104 }}
              outlineColor={colors.border}
              activeOutlineColor={colors.primary}
              right={draft ? (
                <TextInput.Icon
                  icon={({ size, color }) => <X size={size} color={color} />}
                  accessibilityLabel="Clear message"
                  onPress={() => setDraft('')}
                />
              ) : undefined}
            />
            <IconButton
              accessibilityLabel="Send message"
              onPress={() => void handleSend()}
              disabled={!canSend}
              icon={(props) => <Send {...props} />}
            />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  innerWidth: {
    flex: 1,
    minHeight: 0,
    minWidth: 0,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    flexShrink: 0,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  heading: {
    color: colors.text,
    fontWeight: '700',
  },
  statusChip: {
    backgroundColor: colors.background,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusChipText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: 6,
    color: colors.textSoft,
    lineHeight: 21,
    maxWidth: 560,
  },
  conversation: {
    flex: 1,
    minHeight: 0,
  },
  conversationContent: {
    paddingBottom: spacing.md,
  },
  emptyCard: {
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  emptyContent: {
    alignItems: 'stretch',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: radii.pill,
    backgroundColor: colors.secondarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyTitle: {
    color: colors.text,
    fontWeight: '700',
    textAlign: 'left',
    lineHeight: 30,
    maxWidth: 460,
  },
  emptyText: {
    marginTop: 0,
    color: colors.textSoft,
    lineHeight: 21,
    textAlign: 'left',
    maxWidth: 480,
  },
  suggestionLabel: {
    marginTop: spacing.xs,
    marginBottom: 0,
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  suggestionGrid: {
    flexDirection: 'column',
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
  suggestionChip: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    width: '100%',
    minWidth: 0,
  },
  suggestionChipPressed: {
    backgroundColor: colors.background,
  },
  suggestionText: {
    color: colors.text,
    fontWeight: '600',
    lineHeight: 19,
    flexShrink: 1,
  },
  prototypeNote: {
    marginTop: spacing.lg,
    color: colors.subtle,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    maxWidth: 420,
  },
  userRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: spacing.sm,
  },
  noticeRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    marginBottom: spacing.sm,
  },
  userBubble: {
    maxWidth: '85%',
    backgroundColor: colors.primary,
    borderRadius: radii.lg,
    borderBottomRightRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  userText: {
    color: colors.onPrimary,
    lineHeight: 21,
  },
  userTime: {
    marginTop: 4,
    color: colors.borderStrong,
    fontSize: 10,
    alignSelf: 'flex-end',
  },
  noticeBubble: {
    maxWidth: '85%',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderBottomLeftRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    ...shadows.card,
  },
  noticeLabel: {
    color: colors.secondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  noticeText: {
    color: colors.textSoft,
    lineHeight: 21,
  },
  noticeTime: {
    marginTop: 4,
    color: colors.subtle,
    fontSize: 10,
  },
  composerArea: {
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  newConversation: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    marginBottom: 0,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
    backgroundColor: 'transparent',
  },
  newConversationText: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  composerTools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs, marginBottom: spacing.xs },
  input: {
    flex: 1,
    maxHeight: 140,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
  },
});
