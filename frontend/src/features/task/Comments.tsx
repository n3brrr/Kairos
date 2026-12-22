import { useState } from "react";
import { ApiProblem } from "../../api/problem";
import { useAddComment, useComments } from "../../api/queries";
import { timeAgo } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { Panel } from "../../ui/Panel";

const { comments: words } = messages.task;

export function Comments({ taskId }: { taskId: string }) {
  const comments = useComments(taskId);
  const add = useAddComment();
  const now = useNow();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const body = text.trim();

  async function send() {
    if (!body || sending) return;
    setSending(true);
    setProblem(null);
    try {
      await add(taskId, body);
      setText("");
    } catch (failure) {
      // The words stay in the field: they are not lost with the refusal.
      if (!(failure instanceof ApiProblem)) throw failure;
      setProblem(failure.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Panel title={words.title}>
      {comments.data === undefined ? (
        <p className="muted">{comments.isError ? words.loadFailed : messages.loading}</p>
      ) : comments.data.length === 0 ? (
        <p className="muted">{words.none}</p>
      ) : (
        <ul className="rows feed">
          {comments.data.map((comment, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: comments are only ever appended.
            <li key={index}>
              <Avatar id={comment.author === "owner" ? words.you : comment.author} />
              <div className="what">
                <span>{comment.author === "owner" ? words.you : comment.author}</span>
                <p className="comment-text">{comment.text}</p>
              </div>
              <time dateTime={comment.at}>{timeAgo(comment.at, now)}</time>
            </li>
          ))}
        </ul>
      )}
      <form
        className="comment-form"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label className="sr-only" htmlFor="new-comment">
          {words.field}
        </label>
        <input
          id="new-comment"
          className="field"
          type="text"
          placeholder={words.placeholder}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="btn primary" disabled={!body || sending}>
          {words.submit}
        </button>
      </form>
      {problem && <p role="alert">{words.failed(problem)}</p>}
    </Panel>
  );
}
