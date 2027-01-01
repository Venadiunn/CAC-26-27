import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Text } from '../../components/ui';
import { c, Choices, CivicTitle, ResultLink, SearchField, useColumns } from '../../components/CivicLayout';
import BackButton from '../../components/BackButton';
import { useIssueCatalog } from '../../services/issue-catalog';
import { ISSUE_CATEGORIES, searchIssues } from '../../services/issues';
import { dashboard as d } from '../../theme';

export default function IssueBrowserScreen({ embedded = false, header }: { embedded?: boolean; header?: ReactNode } = {}) {
  const router = useRouter();
  const { records, loading } = useIssueCatalog();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedLevel, setSelectedLevel] = useState('All');
  const [sortMode, setSortMode] = useState<'relevance' | 'title'>('relevance');
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(20);

  const levelOptions = useMemo(
    () => ['All', 'Local', 'County', 'State', 'Federal', 'School or district'],
    [],
  );

  const visibleIssues = useMemo(() => {
    const filters = {
      category: selectedCategory === 'All' ? undefined : selectedCategory,
      governmentLevel: selectedLevel === 'All' ? undefined : selectedLevel,
    };

    const results = searchIssues(query, filters, records);
    if (sortMode === 'title') {
      return [...results].sort((a, b) => a.title.localeCompare(b.title));
    }

    return results;
  }, [query, selectedCategory, selectedLevel, sortMode, records]);

  const wide = useColumns();
  const changed = !!query || selectedCategory !== 'All' || selectedLevel !== 'All' || sortMode !== 'relevance';
  const reset = () => {
    setQuery(''); setSelectedCategory('All'); setSelectedLevel('All'); setSortMode('relevance'); setVisibleCount(20);
  };
  return <ScrollView style={c.page} keyboardShouldPersistTaps="handled">
    <View style={c.wrap}>
      {header}
      {!embedded && <><BackButton /><CivicTitle title="Civic issues" label="Missouri" /></>}
      <SearchField placeholder="Search issues or keywords" label="Search issue titles, keywords, or policy questions"
        value={query} onChange={text => { setQuery(text); setVisibleCount(20); }} />
      <Choices label="Category" options={['All', ...ISSUE_CATEGORIES].map(item => [item, item] as const)}
        value={selectedCategory} onSelect={item => { setSelectedCategory(item); setVisibleCount(20); }} />
      <View style={c.actions}>
        <Text accessibilityLiveRegion="polite" style={[d.section, { marginRight: 'auto' }]}>
          {visibleIssues.length} {visibleIssues.length === 1 ? 'issue' : 'issues'}
        </Text>
        {changed && <Button onPress={reset} labelStyle={d.caption}>Reset filters</Button>}
        <Button mode={selectedLevel !== 'All' || sortMode === 'title' ? 'contained' : 'outlined'}
          accessibilityState={{ expanded: showFilters }} onPress={() => setShowFilters(value => !value)}>
          {showFilters ? 'Hide filters' : 'Filters & sort'}
        </Button>
      </View>
      {showFilters && <View style={[c.panel, c.content]}>
        <Text style={d.section}>Government level</Text>
        <Choices label="Government level" wrap options={levelOptions.map(item => [item, item] as const)}
          value={selectedLevel} onSelect={item => { setSelectedLevel(item); setVisibleCount(20); }} />
        <Text style={d.section}>Sort by</Text>
        <Choices label="Sort issues" wrap options={[[ 'relevance', 'Relevance' ], [ 'title', 'Title' ]] as const}
          value={sortMode} onSelect={mode => { setSortMode(mode); setVisibleCount(20); }} />
      </View>}
      {!showFilters && (selectedLevel !== 'All' || sortMode === 'title') &&
        <Text style={d.caption}>{selectedLevel === 'All' ? 'All levels' : selectedLevel} · {sortMode === 'title' ? 'Title A–Z' : 'Relevance'}</Text>}
      {!visibleIssues.length ? <View style={[c.panel, c.content]}>
        <Text style={d.section} accessibilityLiveRegion="polite">{loading ? 'Loading issue catalog…' : 'No issues match this search'}</Text>
        {!loading && <Text style={c.summary}>Try another keyword or a broader government level.</Text>}
      </View> : <View style={c.grid}>
        {visibleIssues.slice(0, visibleCount).map(issue => <ResultLink key={issue.id} wide={wide}
          label={issue.category} title={issue.title} summary={issue.summary}
          meta={[issue.governmentLevels.join(' · '), issue.keywords.slice(0, 3).join(', ')].filter(Boolean).join('   /   ')}
          onPress={() => router.push({ pathname: '/issues/[id]', params: { id: issue.id } })} />)}
      </View>}
      {visibleIssues.length > visibleCount && <Button mode="outlined" onPress={() => setVisibleCount(count => count + 20)}>
        Show more issues ({visibleIssues.length - visibleCount} remaining)
      </Button>}
    </View>
  </ScrollView>;
}
