export interface DayIndexEntry {
  date: string;
  title: string;
  translation?: string | null;
  topics?: string[];
}

export interface ContentIndex {
  days: DayIndexEntry[];
}

export interface RubyToken {
  t: string;
  r?: string | null;
}

export interface ParagraphMeta {
  index?: number;
  translation?: string | null;
}

export interface Sentence {
  text: string;
  ruby?: RubyToken[] | null;
  paragraph?: number;
  start?: number | null;
  end?: number | null;
}

export interface VocabularyItem {
  word: string;
  reading?: string | null;
  meaning: string;
}

export interface GrammarItem {
  form: string;
  explanation: string;
  example?: string | null;
}

export interface Article {
  id: string;
  title: string;
  translation?: string | null;
  audio?: string | null;
  image?: string | null;
  paragraphs?: ParagraphMeta[];
  sentences: Sentence[];
  vocabulary?: VocabularyItem[];
  grammar?: GrammarItem[];
}

export interface SourceLink {
  title: string;
  site: string;
  date: string;
  href: string;
}

export interface DayContent {
  date: string;
  lang?: 'ja' | string;
  title: string;
  translation?: string | null;
  summary?: string | null;
  level?: string | null;
  topics?: string[];
  articles: Article[];
  sources?: SourceLink[];
  notes?: string | null;
}
