import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Logo } from '../src/components/common/MetroBrand';
import { FigmaGuidePage } from '../src/features/metro/FigmaPublicPages';

describe('Vietnam Metro Figma Make UI', () => {
  it('renders the exact Vietnam Metro lotus logo', () => {
    render(<Logo />);
    expect(screen.getByText('VIETNAM')).toBeTruthy();
    expect(screen.getByText('METRO')).toBeTruthy();
  });

  it('renders the passenger guide page with 4 steps and QR gate instructions', () => {
    render(
      <MemoryRouter>
        <FigmaGuidePage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Đi Metro, thật đơn giản')).toBeTruthy();
    expect(screen.getByText('4 bước đi Metro')).toBeTruthy();
    expect(screen.getByText('Quét QR đúng cách')).toBeTruthy();
  });
});
