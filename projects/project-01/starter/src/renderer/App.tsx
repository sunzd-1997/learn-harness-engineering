import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppInfo, AppStatus, Document, QAHistory } from '../shared/types';
import './app.css';

type IconName = 'book' | 'plus' | 'search' | 'file' | 'folder' | 'send' | 'trash' | 'sparkle' | 'database' | 'refresh' | 'chevron';

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5a2.5 2.5 0 0 1 2.5 2.5z"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    file: <><path d="M6 2h8l4 4v16H6z"/><path d="M14 2v5h5M9 13h6M9 17h5"/></>,
    folder: <><path d="M3 6h6l2 2h10v11H3z"/></>,
    send: <><path d="m22 2-7 20-4-9-9-4zM22 2 11 13"/></>,
    trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6"/></>,
    sparkle: <><path d="m12 3 1.4 4.1L17.5 8.5l-4.1 1.4L12 14l-1.4-4.1-4.1-1.4 4.1-1.4zM19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z"/></>,
    database: <><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 8a7 7 0 0 1 11.5-2.1L20 8M4 16l2.4 2.1A7 7 0 0 0 17.9 16"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

const suggestions = ['帮我总结这些文档的核心内容', '文档中有哪些关键决策？', '列出需要跟进的行动项'];

function formatSize(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

export function App() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [history, setHistory] = useState<QAHistory[]>([]);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [status, setStatus] = useState<AppStatus>({ documentsLoaded: 0, indexStatus: 'idle', lastActivity: '' });
  const [query, setQuery] = useState('');
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const [docs, indexStatus, info, savedHistory] = await Promise.all([
      window.knowledgeBase.documents.list(),
      window.knowledgeBase.indexing.status(),
      window.knowledgeBase.app.info(),
      window.knowledgeBase.qa.history(),
    ]);
    setDocuments(docs);
    setStatus(indexStatus);
    setAppInfo(info);
    setHistory(savedHistory);
    setSelectedId(current => current && docs.some(doc => doc.id === current) ? current : docs[0]?.id ?? null);
  }, []);

  useEffect(() => {
    refresh().catch(error => setNotice(error instanceof Error ? error.message : '数据加载失败'));
  }, [refresh]);

  useEffect(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), [history, busy]);

  const filteredDocuments = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return keyword ? documents.filter(doc => doc.title.toLowerCase().includes(keyword)) : documents;
  }, [documents, query]);

  const handleImport = async () => {
    setBusy(true);
    setNotice('');
    try {
      const imported = await window.knowledgeBase.documents.pick();
      for (const doc of imported) await window.knowledgeBase.indexing.start(doc.id);
      if (imported.length) setNotice(`已导入并建立索引：${imported.length} 个文档`);
      await refresh();
      if (imported[0]) setSelectedId(imported[0].id);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '导入失败');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (event: React.MouseEvent, doc: Document) => {
    event.stopPropagation();
    if (!window.confirm(`确定从知识库移除“${doc.title}”吗？`)) return;
    await window.knowledgeBase.documents.delete(doc.id);
    setNotice(`已移除：${doc.title}`);
    await refresh();
  };

  const ask = async (value = question) => {
    const normalized = value.trim();
    if (!normalized || busy) return;
    setQuestion('');
    setBusy(true);
    setHistory(current => [...current, { question: normalized, response: { answer: '', citations: [], confidence: 0, timestamp: new Date().toISOString() } }]);
    try {
      if (documents.some(doc => doc.status !== 'indexed')) await window.knowledgeBase.indexing.start();
      const response = await window.knowledgeBase.qa.ask(normalized);
      setHistory(current => [...current.slice(0, -1), { question: normalized, response }]);
      const nextStatus = await window.knowledgeBase.indexing.status();
      setStatus(nextStatus);
    } catch (error) {
      setHistory(current => current.slice(0, -1));
      setNotice(error instanceof Error ? error.message : '提问失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Icon name="book" size={20}/></span><span>拾光知识库</span></div>
        <button className="import-button" onClick={handleImport} disabled={busy}><Icon name="plus" size={17}/> 导入文档</button>

        <div className="search-box"><Icon name="search" size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索文档" /></div>
        <div className="section-title"><span>我的文档</span><span>{documents.length}</span></div>

        <div className="document-list">
          {filteredDocuments.length ? filteredDocuments.map(doc => (
            <button className={`document-item ${selectedId === doc.id ? 'active' : ''}`} key={doc.id} onClick={() => setSelectedId(doc.id)}>
              <span className="file-icon"><Icon name="file" size={18}/></span>
              <span className="document-meta"><strong>{doc.title}</strong><small>{formatSize(doc.size)} · {doc.status === 'indexed' ? '已索引' : '待索引'}</small></span>
              <span className={`status-dot ${doc.status}`} />
              <span className="delete-button" role="button" title="移除文档" onClick={event => handleDelete(event, doc)}><Icon name="trash" size={15}/></span>
            </button>
          )) : (
            <div className="empty-docs"><span><Icon name="folder" size={24}/></span><p>{query ? '没有匹配的文档' : '还没有文档'}</p><small>{query ? '换个关键词试试' : '导入 Markdown 或文本文件开始使用'}</small></div>
          )}
        </div>

        <button className="data-location" title={appInfo?.dataDirectory} onClick={() => window.knowledgeBase.app.openDataDirectory()}>
          <span><Icon name="database" size={17}/></span><span><small>本地数据目录</small><strong>{appInfo?.dataDirectory ?? '正在读取…'}</strong></span><Icon name="chevron" size={15}/>
        </button>
      </aside>

      <section className="workspace">
        <header className="workspace-header">
          <div><h1>知识问答</h1><p><span className={`online-dot ${status.indexStatus}`} />{documents.length ? `${documents.length} 个文档 · 本地索引${status.indexStatus === 'ready' ? '已就绪' : '准备中'}` : '等待导入文档'}</p></div>
          <button className="icon-button" onClick={() => refresh()} title="刷新"><Icon name="refresh" size={18}/></button>
        </header>

        <div className="conversation">
          {!history.length && (
            <div className="welcome">
              <span className="welcome-icon"><Icon name="sparkle" size={25}/></span>
              <h2>从你的知识中寻找答案</h2>
              <p>{documents.length ? '我会检索本地文档并给出带来源的回答。试着问一个问题吧。' : '先从左侧导入文档，内容将只保存在这台设备的本地数据目录中。'}</p>
              <div className="suggestions">{suggestions.map(item => <button key={item} onClick={() => ask(item)} disabled={!documents.length || busy}>{item}<Icon name="chevron" size={15}/></button>)}</div>
            </div>
          )}

          {history.map((item, index) => (
            <div className="message-group" key={`${item.response.timestamp}-${index}`}>
              <div className="user-message">{item.question}</div>
              <div className="assistant-row"><span className="assistant-avatar"><Icon name="sparkle" size={15}/></span><div className="assistant-message">
                {item.response.answer || <span className="thinking"><i/><i/><i/></span>}
                {!!item.response.citations.length && <div className="citations"><div className="citation-title">参考来源</div>{item.response.citations.map((citation, i) => <button key={`${citation.documentId}-${i}`} onClick={() => setSelectedId(citation.documentId)}><Icon name="file" size={14}/><span><strong>{citation.documentTitle}</strong><small>{citation.excerpt}</small></span></button>)}</div>}
              </div></div>
            </div>
          ))}
          <div ref={endRef}/>
        </div>

        {notice && <button className="notice" onClick={() => setNotice('')}>{notice}</button>}
        <div className="composer-wrap">
          {selectedId && <div className="context-chip"><Icon name="file" size={13}/> 正在参考：{documents.find(doc => doc.id === selectedId)?.title}<button onClick={() => setSelectedId(null)}>×</button></div>}
          <form className="composer" onSubmit={event => { event.preventDefault(); ask(); }}>
            <textarea rows={1} value={question} onChange={e => setQuestion(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } }} placeholder={documents.length ? '向知识库提问…' : '请先导入文档'} disabled={!documents.length || busy}/>
            <button type="submit" disabled={!question.trim() || busy} aria-label="发送"><Icon name="send" size={18}/></button>
          </form>
          <p className="privacy-note">内容与问答记录均保存在本地 · Enter 发送，Shift + Enter 换行</p>
        </div>
      </section>
    </main>
  );
}
