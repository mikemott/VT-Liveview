import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InstallAppButton, InstallAppGuide } from '../InstallApp';

describe('install app controls', () => {
  it('offers installation from a deliberate click', () => {
    const onClick = vi.fn();
    render(<InstallAppButton onClick={onClick} />);
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Install VT LiveView' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('explains iPhone home screen installation without claiming offline coverage', () => {
    const onClose = vi.fn();
    render(<InstallAppGuide platform="ios" isDark={false} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Install VT LiveView' })).toBeInTheDocument();
    expect(screen.getByText(/Choose Add to Home Screen/)).toBeInTheDocument();
    expect(screen.getByText(/Open as Web App/)).toBeInTheDocument();
    expect(screen.getByText(/require an internet connection/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });
});
