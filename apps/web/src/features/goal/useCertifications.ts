import { useState, useEffect, useMemo } from 'react';
import { getAuthHeaders } from '@/lib/authClient';

type Certification = {
  code: string;
  name: string;
  provider: string;
  defaultWeeklyHours?: number;
  defaultWeeks?: number;
  examGuide?: unknown;
};

type CertificationApiItem = {
  code?: unknown;
  name?: unknown;
  provider?: unknown;
  defaultWeeklyHours?: unknown;
  defaultWeeks?: unknown;
  examGuide?: unknown;
};

type ValidCertificationApiItem = CertificationApiItem & {
  code: string;
  name: string;
  provider: string;
};

function isCertificationApiItem(value: unknown): value is CertificationApiItem {
  return Boolean(value && typeof value === 'object');
}

export function useCertifications() {
  const [certifications, setCertifications] = useState<Certification[]>([]);
  const [isLoadingCertifications, setIsLoadingCertifications] = useState(false);

  // ✅ DBの資格 + 「その他」をUIで追加
  const availableCertifications = useMemo<Certification[]>(() => {
    const base = certifications ?? [];
    const hasOther = base.some((c) => c.code === 'other');
    return hasOther
      ? base
      : [...base, { code: 'other', name: 'その他（自由入力）', provider: 'other' }];
  }, [certifications]);

  // ✅ providerでグルーピング（AWSっぽいのはawsに）
  const groupedCertifications = useMemo(() => {
    const aws: Certification[] = [];
    const others: Certification[] = [];

    for (const cert of availableCertifications) {
      if ((cert.provider ?? '').toLowerCase().includes('aws')) aws.push(cert);
      else others.push(cert);
    }

    aws.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    others.sort((a, b) => a.name.localeCompare(b.name, 'ja'));

    return { aws, others };
  }, [availableCertifications]);

  // ✅ 資格マスタ取得
  useEffect(() => {
    const loadCertifications = async () => {
      try {
        setIsLoadingCertifications(true);
        const authHeaders = await getAuthHeaders();
        const res = await fetch('/api/certifications', { headers: authHeaders });

        if (!res.ok) {
          console.error('failed to load certifications', await res.text());
          return;
        }

        const data = (await res.json()) as { certifications?: unknown };
        const list: unknown[] = Array.isArray(data.certifications) ? data.certifications : [];

        // ✅ ここでテーブル形に寄せておく（provider欠けたら捨てる）
        const normalized: Certification[] = list
          .filter(
            (c): c is ValidCertificationApiItem =>
              isCertificationApiItem(c) &&
              typeof c.code === 'string' &&
              typeof c.name === 'string' &&
              typeof c.provider === 'string',
          )
          .map((c) => ({
            code: c.code,
            name: c.name,
            provider: c.provider,
            defaultWeeklyHours: typeof c.defaultWeeklyHours === 'number' ? c.defaultWeeklyHours : undefined,
            defaultWeeks: typeof c.defaultWeeks === 'number' ? c.defaultWeeks : undefined,
            examGuide: c.examGuide,
          }));

        setCertifications(normalized);
      } catch (error) {
        console.error('load certifications error', error);
      } finally {
        setIsLoadingCertifications(false);
      }
    };

    loadCertifications();
  }, []);

  return { availableCertifications, groupedCertifications, isLoadingCertifications };
}
