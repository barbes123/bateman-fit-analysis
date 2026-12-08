import React from 'react';

interface PanelSectionProps {
  title: string;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}

export const PanelSection: React.FC<PanelSectionProps> = ({
  title,
  children,
  className = '',
  bodyClassName = 'p-2.5',
}) => {
  return (
    <section
      className={`bg-white border border-[#bfd0e2] rounded-[4px] shadow-[0_1px_2px_rgba(15,23,42,0.05)] overflow-hidden ${className}`}
    >
      <header className="bg-gradient-to-b from-[#336ca6] to-[#26568a] text-white px-2.5 py-1.5 text-[12.5px] font-semibold tracking-tight select-none border-b border-[#1f4772]">
        {title}
      </header>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
};
