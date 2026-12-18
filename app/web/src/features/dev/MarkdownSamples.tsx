// Sandbox samples for the Markdown pieces and Switch: an editor whose text the view beside it
// renders, a sample post that uses everything a post can (and things it can't, which must not
// render), and the switch from the compose dialog.
import { useState } from 'react';
import { MarkdownEditor } from '../../components/ui/MarkdownEditor';
import { MarkdownView } from '../../components/ui/MarkdownView';
import { Switch } from '../../components/ui/Switch';
import styles from './UiSandbox.module.css';

const SAMPLE_POST = `# Holiday schedule

The office is closed **Dec 24 to Jan 1**. Request any other days on [Time off](/time-off).

## What's open

- On-call stays as scheduled
- Payroll runs early, on _Dec 19_
- ~~Holiday party~~ moved to January

### Contacts

| Team | Who | How |
| --- | --- | --- |
| People Ops | Priya Shah | [Email](mailto:people@example.com) |
| IT | Ravi Patel | [Status page](https://example.com/status) |

1. Save your work
2. Lock your laptop

> Questions? Ask in #general.

These must not render: <script>alert('x')</script> <img src="x" onerror="alert(1)">
![an image](https://example.com/cat.png) and [a script link](javascript:alert(1)).`;

export function MarkdownSamples() {
  const [body, setBody] = useState('Write **something**, then try Preview.\n\n- one\n- two');
  const [pinned, setPinned] = useState(true);

  return (
    <div className={styles['sandbox__stack']}>
      <MarkdownEditor
        label="Post"
        value={body}
        onChange={setBody}
        maxLength={10_000}
        hint="Markdown: **bold**, _italic_, lists, links and tables."
      />
      <MarkdownEditor
        label="With an error"
        value=""
        onChange={() => undefined}
        maxLength={10_000}
        error="Write something."
      />
      <Switch
        label="Pin to top"
        description="Stays first until unpinned"
        checked={pinned}
        onChange={setPinned}
      />
      <Switch
        label="Disabled"
        description="Can't change"
        checked={false}
        onChange={() => undefined}
        disabled
      />
      <Switch
        label="With an error"
        description="Stays first until unpinned"
        checked
        onChange={() => undefined}
        error="Drafts can't be pinned. Publish it to pin it."
      />
      <MarkdownView markdown={SAMPLE_POST} />
    </div>
  );
}
