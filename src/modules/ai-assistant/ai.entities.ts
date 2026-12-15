import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** One conversation between a team member and the business assistant. */
@Entity('ai_chat_sessions')
@Index('idx_ai_sessions_owner', ['tenantId', 'userId', 'updatedAt'])
export class AiChatSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 160, default: 'New conversation' })
  title: string;

  /**
   * The exact message history sent to the Claude API (assistant turns are
   * stored verbatim, including thinking and tool-use blocks, so they can be
   * replayed unchanged on the next turn).
   */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  apiMessages: any[];

  @Column({ type: 'int', default: 0 })
  inputTokens: number;

  @Column({ type: 'int', default: 0 })
  outputTokens: number;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}

/** What the person sees in the chat: their question and the assistant's answer. */
@Entity('ai_chat_messages')
@Index('idx_ai_messages_session', ['sessionId', 'createdAt'])
export class AiChatMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  sessionId: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'varchar', length: 20 })
  role: 'user' | 'assistant';

  @Column({ type: 'text' })
  content: string;

  /** Names of the data tools used to produce an answer (shown as "Looked at: sales, stock"). */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  toolsUsed: string[];

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;
}

/**
 * Facts the business has taught the assistant ("we close on Sundays",
 * "Ikeja is our flagship outlet"). Included in every conversation so the
 * assistant gets better at answering for this business over time.
 */
@Entity('ai_business_memories')
@Index('idx_ai_memories_tenant', ['tenantId', 'createdAt'])
export class AiBusinessMemory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  tenantId: string;

  @Column({ type: 'text' })
  fact: string;

  @Column({ type: 'uuid', nullable: true })
  createdBy?: string;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
