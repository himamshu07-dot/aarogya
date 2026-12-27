import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { config } from '../config.js';

export type UserRole = 'patient' | 'doctor' | 'hospital_admin' | 'ambulance_operator';

export interface PatientProfile {
  savedLandmark: string | null;
  savedLat: number | null;
  savedLng: number | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  bloodGroup: string | null;
  medicalAlerts: string | null;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  hospitalId: string | null;
  ambulanceId: string | null;
  doctorId: string | null;
  patientProfile?: PatientProfile;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function signToken(user: AuthUser): string {
  return jwt.sign(user, config.jwtSecret, { expiresIn: '24h' });
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const token = header.slice(7);
    try {
      req.user = jwt.verify(token, config.jwtSecret) as AuthUser;
    } catch {
      // Invalid token ignored for optional auth
    }
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required for this portal.' });
      return;
    }
    try {
      const user = jwt.verify(header.slice(7), config.jwtSecret) as AuthUser;
      if (!roles.includes(user.role)) {
        res.status(403).json({ error: `Role "${user.role}" does not have access to this resource.` });
        return;
      }
      req.user = user;
      next();
    } catch {
      res.status(401).json({ error: 'Session expired or invalid token.' });
    }
  };
}
