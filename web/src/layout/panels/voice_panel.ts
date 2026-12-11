/**
 * Voice Panel — joe's Voice window, in a frame.
 *
 * Talking with the harness is joe's: it holds the microphone, the transcript
 * and the buttons, and this panel shows the page joe serves for that and adds
 * nothing to it. What is typed to the harness is the Harness panel's.
 *
 * The server says where that page is, or why there is none to show. Asked when
 * the panel opens and on *try again*, and not while the frame is shown: joe's
 * page says for itself when joe has gone.
 */

import m from 'mithril';

import type { LayoutContext } from '../layout_context';
import { EstateService } from '../../features/estate/estate_service';
import { ProblemView } from '../../features/estate/problem_view';
import type { SeamProblem } from '../../features/estate/seam_client';
import { isProblem } from '../../features/estate/seam_client';
import '../../features/estate/estate.css';
import './voice_panel.css';

export function createVoicePanel(ctx: LayoutContext): m.Component {
  let page = '';
  let problem: SeamProblem | null = null;

  const ask = () => {
    problem = null;
    void EstateService.voice(ctx.appState.api.estate).then((found) => {
      if (isProblem(found)) problem = found.problem;
      else page = String(found.document.page ?? '');
      m.redraw();
    });
  };

  return {
    oninit: ask,

    view: () => m('div.gl-panel.gl-panel--voice', page
      ? m('iframe.voice__frame', { src: page, title: 'joe’s Voice window' })
      : problem
        ? m(ProblemView, {
            problem,
            prefix: 'voice',
            note: 'An instruction or an answer can be typed in the Harness panel.',
            onRetry: ask,
          })
        : m('p.estate__pending', 'asking where joe is…')),
  };
}
