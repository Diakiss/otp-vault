import { useEffect, useState } from 'preact/hooks';
import type { BackupStatus, Reply } from '../../messaging/protocol.ts';
import { vaultClient } from './vault-client.ts';

/**
 * État de la sauvegarde (ADR-0016), relu à chaque changement de `revision`, par exemple le nombre de comptes de la
 * popup. Une réponse arrivée après une relecture plus récente est ignorée.
 */
export function useBackupStatus(revision: number): Reply<BackupStatus> | undefined {
  const [status, setStatus] = useState<Reply<BackupStatus>>();
  useEffect(() => {
    let current = true;
    void vaultClient({ kind: 'backup/status' }).then((reply) => {
      if (current) {
        setStatus(reply);
      }
    });
    return () => {
      current = false;
    };
  }, [revision]);
  return status;
}
