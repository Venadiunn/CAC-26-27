import { type ComponentRef, useEffect, useRef, useState } from 'react';
import AccountGate from '../../components/AccountGate';
import { useAuth } from '../../lib/auth-context';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, IconButton, Text, TextInput } from '../../components/ui';
import { Landmark, Megaphone, RotateCcw, ScrollText, Send, Users, X } from 'lucide-react-native';
import { c, CivicTitle, Headline } from '../../components/CivicLayout';
import AiResponseDetails from '../../components/AiResponseDetails';
import FormattedAiResponse from '../../components/FormattedAiResponse';
import { HelperPending, ResponseFade, useHelperMotionAllowed } from '../../components/HelperResponseMotion';
import DetailSelector from '../../components/DetailSelector';
import type { DetailLevel } from '../../lib/ai-detail';
import { aiMode, aiNotice, askCivicHelper, liveAiEnabled } from '../../services/ai';
import { ApiError } from '../../services/client-api';
import { colors, dashboard as d } from '../../theme';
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
  const conversation = useRef<ComponentRef<typeof ScrollView>>(null);
  const motionAllowed = useHelperMotionAllowed();
  const lastShown = useRef<string | null>(null);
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
          ref={conversation}
          style={styles.conversation}
          contentContainerStyle={[styles.conversationContent, !messages.length && styles.welcome]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <CivicTitle label={aiMode === 'pilot' ? 'AI pilot' : 'Preview'} title="Civic Helper" />
          <Text style={styles.subtitle}>{liveAiEnabled ? aiNotice : 'AI answers are available in the invite-only pilot.'}</Text>
          {!liveAiEnabled && <Button mode="outlined" onPress={() => void Linking.openURL('https://helper.voicepulse.us/helper')}>Open AI Civic Helper</Button>}
          {messages.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Card.Content style={styles.emptyContent}>
                <Headline compact centered>{liveAiEnabled ? 'Ask a civic question' : 'Preview a civic question'}</Headline>
                <Text style={[c.summary, c.center]}>Select a question to edit it before sending, or write your own.</Text>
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

              </Card.Content>
            </Card>
          ) : (
            <>
              {messages.map((message) => (
                <View key={message.id} onLayout={({ nativeEvent }) => {
                  if (message.id !== messages[messages.length - 1]?.id || lastShown.current === message.id) return;
                  lastShown.current = message.id;
                  conversation.current?.scrollTo({ y: Math.max(0, nativeEvent.layout.y - 12), animated: false });
                }} style={message.role === 'user' ? styles.userRow : styles.noticeRow}>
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

        <View style={styles.composerArea}>
          <View style={[styles.composerTools, !messages.length && c.centeredRow]}>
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
              numberOfLines={Platform.OS === 'web' && !draft ? 1 : undefined}
              accessibilityLabel="Civic question message input"
              style={styles.input}
              contentStyle={{ minHeight: 44, maxHeight: 104, paddingVertical: 10, textAlignVertical: 'center' }}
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
  container: c.page,
  innerWidth: { flex: 1, minHeight: 0, width: '100%', maxWidth: 860, alignSelf: 'center' },
  conversation: { flex: 1, minHeight: 0 },
  conversationContent: { padding: 16, gap: 12 },
  welcome: { flexGrow: 1, justifyContent: 'center' },
  subtitle: { ...c.summary, textAlign: 'center' },
  emptyCard: { ...c.panel, ...c.rule },
  emptyContent: { padding: 16, gap: 10 },
  suggestionGrid: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  suggestionChip: { flexGrow: 1, flexBasis: 300, flexShrink: 1, maxWidth: '100%', flexDirection: 'row', minHeight: 58,
    borderWidth: 1, borderColor: d.stroke, borderRadius: 8, alignItems: 'center', gap: 12, padding: 12 },
  suggestionChipPressed: { backgroundColor: colors.surfaceAlt },
  suggestionText: { color: d.navy, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  userRow: { alignItems: 'flex-end' },
  noticeRow: { alignItems: 'flex-start' },
  userBubble: { backgroundColor: d.navy, borderRadius: 14, borderBottomRightRadius: 3, maxWidth: '90%', padding: 14, gap: 6 },
  userText: { color: colors.surface, lineHeight: 24 },
  userTime: { ...d.caption, color: '#DDE9FD', alignSelf: 'flex-end' },
  noticeBubble: { ...c.panel, padding: 16, gap: 8, maxWidth: '100%', borderBottomLeftRadius: 3 },
  noticeLabel: c.label,
  noticeTime: d.caption,
  composerArea: { backgroundColor: colors.surface, borderTopWidth: 1, borderColor: d.stroke, padding: 12, paddingHorizontal: 16, gap: 4 },
  newConversation: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  newConversationText: { color: d.icon, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  composerTools: { ...c.actions, justifyContent: 'space-between' },
  input: { flex: 1, borderRadius: 10, minHeight: 52 },
});
