import type { Meta, StoryObj } from '@storybook/react';
import { Card } from '../components/ui/index';

const meta: Meta<typeof Card> = {
  title: 'UI/Card',
  component: Card,
  tags: ['autodocs'],
  argTypes: {
    hover: { control: 'boolean' },
  },
};
export default meta;

type Story = StoryObj<typeof Card>;

export const Default: Story = {
  args: {
    children: (
      <div className="p-4">
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">Card Title</h3>
        <p className="text-xs text-[var(--text-tertiary)]">This is a card with some content inside it.</p>
      </div>
    ),
  },
};

export const Hoverable: Story = {
  args: {
    hover: true,
    children: (
      <div className="p-4">
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">Hover Me</h3>
        <p className="text-xs text-[var(--text-tertiary)]">This card highlights on hover.</p>
      </div>
    ),
  },
};
