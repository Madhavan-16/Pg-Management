import { createContext, useContext, useEffect, useState } from 'react';
import { useBranches } from '../api/hooks';

const BranchContext = createContext({ branchId: '', setBranchId: () => {}, branches: [] });

export function BranchProvider({ children }) {
  const { data: branches = [] } = useBranches();
  const [branchId, setBranchId] = useState(() => localStorage.getItem('pgms_branch') || '');

  useEffect(() => {
    if (branchId && branches.length && !branches.some((b) => String(b.id) === String(branchId))) {
      setBranchId('');
    }
  }, [branches, branchId]);

  useEffect(() => {
    localStorage.setItem('pgms_branch', branchId);
  }, [branchId]);

  return <BranchContext.Provider value={{ branchId, setBranchId, branches }}>{children}</BranchContext.Provider>;
}

export const useBranch = () => useContext(BranchContext);
