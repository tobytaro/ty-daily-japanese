import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  groupSentencesIntoParagraphs,
  hasMatchingRubyTokens,
  hasSentenceTimings,
  isTimedSentence,
} from '../lib/content';
import type { Article, Sentence } from '../types/content';

interface ArticleCardProps {
  article: Article;
  articleNumber: number;
  imageUrl: string | null;
  hasAudio: boolean;
  isActiveArticle: boolean;
  isPlaying: boolean;
  activeSentenceIndex: number;
  onSelectArticle: (articleId: string) => void;
  onSentenceTap: (articleId: string, sentenceIndex: number, startSeconds: number) => void;
}

function renderSentenceTokens(sentence: Sentence) {
  if (!hasMatchingRubyTokens(sentence)) {
    return sentence.text;
  }

  return sentence.ruby.map((token, idx) => {
    const reading = typeof token.r === 'string' ? token.r.trim() : '';
    if (reading && reading !== token.t) {
      return (
        <ruby key={idx}>
          {token.t}
          <rp>(</rp>
          <rt>{reading}</rt>
          <rp>)</rp>
        </ruby>
      );
    }
    return <Fragment key={idx}>{token.t}</Fragment>;
  });
}

function needsTrailingSpace(text: string): boolean {
  return /[A-Za-z0-9.!?]$/.test(text);
}

export function ArticleCard({
  article,
  articleNumber,
  imageUrl,
  hasAudio,
  isActiveArticle,
  isPlaying,
  activeSentenceIndex,
  onSelectArticle,
  onSentenceTap,
}: ArticleCardProps) {
  const sentenceRefs = useRef<Map<number, HTMLSpanElement>>(new Map());
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [imageUrl]);

  const paragraphs = useMemo(
    () => groupSentencesIntoParagraphs(article.sentences, article.paragraphs),
    [article.sentences, article.paragraphs],
  );
  const timed = useMemo(
    () => hasAudio && hasSentenceTimings(article.sentences),
    [article.sentences, hasAudio],
  );

  const vocabulary = article.vocabulary ?? [];
  const grammar = article.grammar ?? [];
  const hasStudyPane = vocabulary.length > 0 || grammar.length > 0;

  useEffect(() => {
    if (!isActiveArticle || !timed || activeSentenceIndex < 0) return;
    const node = sentenceRefs.current.get(activeSentenceIndex);
    if (!node) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    node.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [activeSentenceIndex, isActiveArticle, timed]);

  return (
    <article
      id={`article-${article.id}`}
      className={[
        'article-card',
        isActiveArticle ? 'is-selected' : '',
        !hasStudyPane ? 'is-single-pane' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-labelledby={`heading-${article.id}`}
    >
      <div className="article-reading-pane">
        <div className="article-kicker-row">
          <span className="article-kicker">Article {articleNumber}</span>

          <button
            type="button"
            className={`article-audio-chip${isActiveArticle ? ' is-current' : ''}`}
            onClick={() => onSelectArticle(article.id)}
            aria-pressed={isActiveArticle}
          >
            {hasAudio
              ? isActiveArticle && isPlaying
                ? 'Playing in player'
                : isActiveArticle
                  ? 'Selected in player'
                  : 'Load in player'
              : isActiveArticle
                ? 'Audio not yet available.'
                : 'Select in player'}
          </button>
        </div>

        <h2 id={`heading-${article.id}`} className="article-title">
          {article.title}
        </h2>

        {article.translation && (
          <p className="article-translation" lang="zh-Hans">
            {article.translation}
          </p>
        )}

        {imageUrl && !imageFailed && (
          <figure className="article-figure">
            <img
              src={imageUrl}
              alt={article.title}
              className="article-image"
              loading="lazy"
              decoding="async"
              onError={() => setImageFailed(true)}
            />
          </figure>
        )}

        {timed && (
          <p className="sync-hint">
            Tap any sentence to jump to it and play.
          </p>
        )}

        <div className="article-body">
          {paragraphs.map((group, pIdx) => (
            <div key={pIdx} className="article-paragraph-block">
              <p className="article-paragraph">
                {group.sentences.map(({ index, sentence }, itemIdx) => {
                  const sentenceTimed = hasAudio && isTimedSentence(sentence);
                  const isHighlighted =
                    isActiveArticle && sentenceTimed && activeSentenceIndex === index;

                  return (
                    <Fragment key={index}>
                      <span
                        ref={(el) => {
                          if (el) {
                            sentenceRefs.current.set(index, el);
                          } else {
                            sentenceRefs.current.delete(index);
                          }
                        }}
                        data-sentence-index={index}
                        data-sentence-text={sentence.text}
                        className={[
                          'sentence',
                          sentenceTimed ? 'is-interactive' : '',
                          isHighlighted ? 'is-highlighted' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        role={sentenceTimed ? 'button' : undefined}
                        tabIndex={sentenceTimed ? 0 : undefined}
                        aria-current={isHighlighted ? 'true' : undefined}
                        onClick={
                          sentenceTimed
                            ? () => onSentenceTap(article.id, index, sentence.start)
                            : undefined
                        }
                        onKeyDown={
                          sentenceTimed
                            ? (e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onSentenceTap(article.id, index, sentence.start);
                                }
                              }
                            : undefined
                        }
                      >
                        {renderSentenceTokens(sentence)}
                      </span>
                      {itemIdx < group.sentences.length - 1 &&
                      needsTrailingSpace(sentence.text)
                        ? ' '
                        : ''}
                    </Fragment>
                  );
                })}
              </p>

              {group.translation && (
                <p className="paragraph-translation" lang="zh-Hans">
                  {group.translation}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      {hasStudyPane && (
        <div className="article-study-pane">
          {vocabulary.length > 0 && (
            <section
              className="vocab-section"
              aria-labelledby={`vocab-${article.id}`}
            >
              <h3 id={`vocab-${article.id}`} className="section-label">
                Vocabulary
              </h3>
              <dl className="vocab-list">
                {vocabulary.map((item, idx) => (
                  <div key={`${item.word}-${idx}`} className="vocab-item">
                    <dt className="vocab-word">
                      <span>{item.word}</span>
                      {item.reading && item.reading !== item.word && (
                        <span className="vocab-reading">{item.reading}</span>
                      )}
                    </dt>
                    <dd className="vocab-meaning" lang="zh-Hans">
                      {item.meaning}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {grammar.length > 0 && (
            <section
              className="grammar-section"
              aria-labelledby={`grammar-${article.id}`}
            >
              <h3 id={`grammar-${article.id}`} className="section-label">
                Grammar
              </h3>
              <dl className="grammar-list">
                {grammar.map((item, idx) => (
                  <div key={`${item.form}-${idx}`} className="grammar-item">
                    <dt className="grammar-form">{item.form}</dt>
                    <dd className="grammar-explanation" lang="zh-Hans">
                      {item.explanation}
                    </dd>
                    {item.example && (
                      <dd className="grammar-example">{item.example}</dd>
                    )}
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      )}
    </article>
  );
}
