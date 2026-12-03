'use client'

import { Description, FieldError, Input, Label, TextField } from '@heroui/react'
import { type Control, Controller, type FieldValues, type Path } from 'react-hook-form'

type ControlledFieldProps<T extends FieldValues> = {
  control: Control<T>
  name: Path<T>
  label: string
  type?: string
  placeholder?: string
  autoComplete?: string
  description?: string
  isRequired?: boolean
  isDisabled?: boolean
}

export function ControlledField<T extends FieldValues>({
  control,
  name,
  label,
  type,
  placeholder,
  autoComplete,
  description,
  isRequired,
  isDisabled,
}: ControlledFieldProps<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <TextField
          isDisabled={isDisabled}
          isInvalid={Boolean(fieldState.error)}
          isRequired={isRequired}
          name={field.name}
          onChange={field.onChange}
          type={type}
          validationBehavior="aria"
          value={String(field.value ?? '')}
        >
          <Label>{label}</Label>
          <Input
            autoComplete={autoComplete}
            placeholder={placeholder}
            ref={field.ref}
            variant="secondary"
          />
          {fieldState.error ? (
            <FieldError>{fieldState.error.message}</FieldError>
          ) : description ? (
            <Description>{description}</Description>
          ) : null}
        </TextField>
      )}
    />
  )
}
