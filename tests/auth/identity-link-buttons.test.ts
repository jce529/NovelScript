import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IdentityLinkButtons, LINK_BUTTON_LABEL, startIdentityLink } from '../../components/account/IdentityLinkButtons';

describe('startIdentityLink (D-03·D-07)', () => {
  it('calls linkIdentity with intent=link, the provider and a validated next', async () => {
    const linkIdentity = vi.fn().mockResolvedValue({ error: null });
    expect(await startIdentityLink({ linkIdentity }, 'kakao', 'http://localhost:3000', '/studio/w1/chapters/c1')).toBe(true);
    expect(linkIdentity).toHaveBeenCalledWith({
      provider: 'kakao',
      options: {
        redirectTo: 'http://localhost:3000/auth/callback?intent=link&provider=kakao&next=%2Fstudio%2Fw1%2Fchapters%2Fc1',
      },
    });
  });

  it('falls back to the account screen for an unsafe returnTo', async () => {
    const linkIdentity = vi.fn().mockResolvedValue({ error: null });
    await startIdentityLink({ linkIdentity }, 'google', 'https://novelscript.app', 'https://evil.example');
    expect(linkIdentity.mock.calls[0][0].options.redirectTo).toBe(
      'https://novelscript.app/auth/callback?intent=link&provider=google&next=%2Fsettings%2Faccount',
    );
  });

  it('reports an immediate error such as manual_linking_disabled', async () => {
    const linkIdentity = vi.fn().mockResolvedValue({ error: { code: 'manual_linking_disabled', status: 404 } });
    expect(await startIdentityLink({ linkIdentity }, 'kakao', 'http://localhost:3000', '/settings/account')).toBe(false);
    const throwing = vi.fn().mockRejectedValue(new Error('network'));
    expect(await startIdentityLink({ linkIdentity: throwing }, 'google', 'http://localhost:3000', '/settings/account')).toBe(false);
  });

  it('refuses a provider outside the allow-list', async () => {
    const linkIdentity = vi.fn();
    expect(await startIdentityLink({ linkIdentity }, 'github' as never, 'http://localhost:3000', '/')).toBe(false);
    expect(linkIdentity).not.toHaveBeenCalled();
  });
});

describe('IdentityLinkButtons render', () => {
  it('renders two 44px outline buttons, kakao first, not busy', () => {
    const html = renderToStaticMarkup(React.createElement(IdentityLinkButtons, { returnTo: '/settings/account' }));
    expect(html.indexOf(LINK_BUTTON_LABEL.kakao)).toBeLessThan(html.indexOf(LINK_BUTTON_LABEL.google));
    expect(html.match(/h-11/g)?.length).toBe(2);
    expect(html).not.toContain('aria-busy');
    expect(html).not.toContain('disabled=""');
  });
});
