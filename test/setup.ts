import { beforeEach } from 'vitest';
import { installChromeMock, resetChromeMock } from './chrome-mock';

installChromeMock();
beforeEach(() => resetChromeMock());
