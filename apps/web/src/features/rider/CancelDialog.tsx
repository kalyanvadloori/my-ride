import { useEffect, useState } from 'react';
import {
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  Stack,
  Typography,
} from '@mui/material';
import { formatFare } from '@my-ride/shared';

import { api } from '@/lib/api';
import { palette } from '@/theme/tokens';

interface CancelDialogProps {
  rideId: string | null;
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

/**
 * The fee is fetched from the server rather than computed here — the client's copy
 * of the grace-window clock is not the one that decides what gets charged.
 */
export function CancelDialog({ rideId, open, onClose, onConfirm }: CancelDialogProps) {
  const [quote, setQuote] = useState<{ allowed: boolean; fee: number; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !rideId) return;
    setQuote(null);
    api
      .cancellationQuote(rideId)
      .then(setQuote)
      .catch(() =>
        setQuote({ allowed: true, fee: 0, message: 'Are you sure you want to cancel this ride?' }),
      );
  }, [open, rideId]);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogContent sx={{ pt: 3, pb: 1 }}>
        <Stack spacing={1.5}>
          <Typography variant="h6">Cancel this ride?</Typography>

          {!quote ? (
            <Stack alignItems="center" sx={{ py: 2 }}>
              <CircularProgress size={20} thickness={5} />
            </Stack>
          ) : (
            <>
              <Typography variant="body2" sx={{ color: palette.textSecondary }}>
                {quote.message}
              </Typography>
              {quote.fee > 0 && (
                <Typography variant="subtitle1" sx={{ color: palette.danger }}>
                  Cancellation fee: {formatFare(quote.fee)}
                </Typography>
              )}
            </>
          )}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ p: 2, pt: 1, gap: 1 }}>
        <Button onClick={onClose} disabled={busy} sx={{ color: palette.textSecondary }}>
          Keep ride
        </Button>
        <Button
          variant="contained"
          color="error"
          disabled={busy || quote?.allowed === false}
          onClick={handleConfirm}
        >
          {busy ? 'Cancelling…' : 'Cancel ride'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
